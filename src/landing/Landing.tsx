import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { navigate } from "../nav";
import { Logo, Wordmark } from "../ui/Logo";
import { buildTemplate, type TemplateName, type TemplateParams } from "../../shared/templates";
import { emptyDesign, type Design } from "../../shared/types";
import { MATERIALS } from "../../shared/materials";
import { estimate, money } from "../../shared/estimate";
import { swatchStyle } from "../studio/Panels";

const Viewer = lazy(() => import("../three/Viewer"));

function piece(t: TemplateName, params: TemplateParams, name?: string): Design {
  const r = buildTemplate(t, params);
  return { ...emptyDesign(name ?? r.name, r.category), parts: r.parts, template: { name: t, params: r.params as Record<string, unknown> } };
}

const SHOWCASE: { key: string; label: string; prompt: string; design: () => Design }[] = [
  { key: "sun", label: "Sunflower centre table", prompt: "“A sunflower-shaped centre table in teak.”", design: () => piece("coffee_table", { topShape: "flower", petals: 16, width: 920, height: 420, material: "teak", accentMaterial: "walnut" }, "Sunflower centre table") },
  { key: "ward", label: "Two-door wardrobe", prompt: "“Wardrobe 1200 wide, 2100 tall, 600 deep. Profile handles.”", design: () => piece("wardrobe", { width: 1200, height: 2100, depth: 600, handle: "profile", material: "oak_veneer_ply", dividerPositions: [0.5], shelves: [4, 0], doors: "single" }) },
  { key: "chair", label: "Spindle chair", prompt: "“An ash dining chair with a spindle back and a cane seat.”", design: () => piece("chair", { material: "ash", backStyle: "spindles", seatMaterial: "rattan_cane" }) },
  { key: "side", label: "Walnut sideboard", prompt: "“Low walnut sideboard, three bays, brass knobs.”", design: () => piece("sideboard", { width: 1700, material: "walnut_veneer_ply", compartments: 3, handle: "knob", accentMaterial: "brass", drawers: 2, drawerCompartment: 1 }) },
];

function useInView(id: string) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [id]);
  return seen;
}

export default function Landing() {
  const [k, setK] = useState(0);
  const designs = useMemo(() => SHOWCASE.map((s) => s.design()), []);
  const hero = designs[0];
  const est = useMemo(() => estimate(hero, { currency: "USD", hourlyRate: 38, team: 1, skill: "pro", coats: 3, hoursPerDay: 8, wastePct: 0 }), [hero]);
  const est3 = useMemo(() => estimate(hero, { currency: "USD", hourlyRate: 38, team: 3, skill: "pro", coats: 3, hoursPerDay: 8, wastePct: 0 }), [hero]);
  const galleryVisible = useInView("gallery");
  const go = (e: React.MouseEvent) => { e.preventDefault(); navigate("/studio"); };

  return (
    <div className="landing">
      <nav className="nav">
        <a href="/" className="nav-brand"><Wordmark /></a>
        <div className="nav-links">
          <a href="#how">How it works</a>
          <a href="#principle">Human-led</a>
          <a href="#gallery">Gallery</a>
          <a href="#budget">Budget</a>
        </div>
        <a href="/studio" onClick={go} className="btn-dark">Open the studio</a>
      </nav>

      <header className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><i />AI furniture studio</span>
          <h1>Anybody can make furniture. <em>Now.</em></h1>
          <p className="lede">Say it, sketch it, or show a photo. GoodFurn drafts real, buildable furniture on a live 3D workbench while you talk — and you make every call. Then get the cut list, the budget, and how long it takes to build.</p>
          <div className="hero-ctas">
            <a href="/studio" onClick={go} className="btn-dark lg">Start designing — it's free</a>
            <a href="#how" className="btn-ghost lg">See how it works</a>
          </div>
          <ul className="proof">
            <li><b>Real joinery</b> mortise &amp; tenon, dovetails, 18 mm carcasses</li>
            <li><b>Real materials</b> 30 timbers, boards, metals, stones &amp; fabrics</li>
            <li><b>Real numbers</b> cut list, cost, hours for 1 or a team</li>
          </ul>
        </div>
        <div className="hero-stage">
          <Suspense fallback={<div className="stage-loading" />}>
            <Viewer design={hero} env="studio" interactive={false} autoRotate post />
          </Suspense>
          <div className="float-chat">
            <div className="fc-user">Make a sunflower-shaped centre table in teak.</div>
            <div className="fc-bot"><Logo size={14} /> Teak petals, a walnut seed-head with a brass ring, and a turned stem on leaf feet. Want the petals rounder?</div>
          </div>
          <div className="float-cost">
            <span>Build estimate</span>
            <strong>{money(est.totals.all, "USD")}</strong>
            <em>{est.calendarDays.toFixed(1)} days solo · {est3.calendarDays.toFixed(1)} days with 3</em>
          </div>
        </div>
      </header>

      <section id="how" className="how">
        <h2>Imagination in. <em>Workshop-ready</em> out.</h2>
        <div className="steps">
          {[
            ["01", "Talk or show", "Describe the piece in your words or drop a photo of something you love. Mix both: “this, but in walnut and 20 cm wider.”"],
            ["02", "Watch it build", "Every decision lands on the 3D grid as it's made — legs, carcass, doors, handles — in photo-real materials."],
            ["03", "Shape it by hand", "Click any part to change its size, material or joint. Lock what you love; the AI won't touch it."],
            ["04", "Price it, build it", "A cut list, sheet count, hardware, finish and labour — for one maker or a team of eight."],
          ].map(([n, t, d]) => (
            <article key={n}><span>{n}</span><h3>{t}</h3><p>{d}</p></article>
          ))}
        </div>
      </section>

      <section id="principle" className="principle">
        <div className="principle-copy">
          <span className="eyebrow dark"><i />Our principle</span>
          <h2>AI drafts. <em>You decide.</em></h2>
          <p>Good furniture comes from someone who knows their craft. GoodFurn's maker brings thirty years of bench knowledge — but you're the designer. It drafts fast, asks before it guesses, and tells you plainly when something won't stand.</p>
        </div>
        <div className="principle-grid">
          <div><h4>🔒 Lock what you love</h4><p>Locked parts are off-limits to the AI. It suggests; you approve.</p></div>
          <div><h4>✋ Your hands count</h4><p>Every hand edit is shared with the maker, so the next suggestion builds on your choices.</p></div>
          <div><h4>⚠ The maker's check</h4><p>Shelf sag, tip-over risk, door widths, knee clearance, sheet sizes, floating parts — flagged before you cut.</p></div>
          <div><h4>❓ Asks, doesn't assume</h4><p>“Where should the divider go?” — the real decisions come back to you as one tap.</p></div>
        </div>
      </section>

      <section id="gallery" className="gallery">
        <h2>From the playground</h2>
        <p className="sub">Real pieces, built by the same parametric engine your maker uses. Drag to look around.</p>
        <div className="gallery-tabs">
          {SHOWCASE.map((s, i) => <button key={s.key} className={i === k ? "on" : ""} onClick={() => setK(i)}>{s.label}</button>)}
        </div>
        <div className="gallery-stage">
          {galleryVisible && (
            <Suspense fallback={<div className="stage-loading" />}>
              <Viewer key={SHOWCASE[k].key} design={designs[k]} env="grid" interactive={false} showDims autoRotate post />
            </Suspense>
          )}
          <div className="gallery-prompt">{SHOWCASE[k].prompt}</div>
          <a href="/studio" onClick={go} className="btn-dark gallery-cta">Make your own →</a>
        </div>
      </section>

      <section className="materials">
        <h2>Materials you can almost touch</h2>
        <p className="sub">Timbers with real grain, stone with real veins, upholstery with real weave — or upload a photo of your own finish.</p>
        <div className="mat-strip">
          {MATERIALS.filter((_, i) => i % 1 === 0).slice(0, 18).map((m) => (
            <div key={m.id} className="mat"><span style={swatchStyle(m.id)} /><b>{m.name}</b><em>{m.blurb}</em></div>
          ))}
        </div>
      </section>

      <section id="budget" className="budget-sec">
        <div>
          <span className="eyebrow"><i />Budget card</span>
          <h2>Know the cost <em>before</em> the first cut.</h2>
          <p>GoodFurn prices your piece from its actual parts: board feet of timber, sheets of ply, hinges and runners, finish by the square metre — and labour by the joint. Slide the team size and watch the calendar shrink (and the coordination cost grow).</p>
          <a href="/studio" onClick={go} className="btn-dark lg">Price your idea</a>
        </div>
        <div className="mock-budget">
          <header><b>Sunflower centre table</b><span>teak · walnut · brass</span></header>
          <div className="mb-row"><span>Timber</span><b>{est.boardFeet.toFixed(1)} bd ft</b><b>{money(est.totals.materials, "USD")}</b></div>
          <div className="mb-row"><span>Hardware &amp; finish</span><b>{est.finish.area.toFixed(1)} m²</b><b>{money(est.totals.hardware + est.totals.finish, "USD")}</b></div>
          <div className="mb-row"><span>Labour · pro joiner</span><b>{est.laborHours.toFixed(0)} h</b><b>{money(est.totals.labor, "USD")}</b></div>
          <div className="mb-total"><span>Total</span><b>{money(est.totals.all, "USD")}</b></div>
          <div className="mb-team">
            {[1, 2, 3, 4].map((n) => {
              const e = n === 1 ? est : n === 3 ? est3 : estimate(hero, { currency: "USD", hourlyRate: 38, team: n, skill: "pro", coats: 3, hoursPerDay: 8, wastePct: 0 });
              return <div key={n} className={n === 1 ? "on" : ""}><span>{n === 1 ? "Solo" : `${n} people`}</span><b>{e.calendarDays.toFixed(1)} d</b></div>;
            })}
          </div>
        </div>
      </section>

      <section className="final">
        <Logo size={44} />
        <h2>What will you make today?</h2>
        <p>A centre table shaped like a sunflower. A wardrobe that fits that awkward alcove. A chair like your grandmother's. Start with a sentence.</p>
        <a href="/studio" onClick={go} className="btn-sun lg">Open the GoodFurn studio</a>
      </section>

      <footer className="foot">
        <Wordmark />
        <span>Good furniture, from imagination. © {new Date().getFullYear()} GoodFurn</span>
      </footer>
    </div>
  );
}
