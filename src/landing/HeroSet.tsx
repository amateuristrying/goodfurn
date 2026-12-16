import { useMemo } from "react";
import Viewer from "../three/Viewer";
import { estimate, money } from "../../shared/estimate";
import { builtParts, sunflowerSet } from "./heroScene";

/** Hero stage: the sunflower set and its build estimate. Lazy-loaded with three.js. */
export default function HeroSet() {
  const set = useMemo(() => sunflowerSet(), []);
  const [solo, team3] = useMemo(
    () => [1, 3].map((team) => estimate(builtParts(set), { currency: "USD", hourlyRate: 38, team, skill: "pro", coats: 3, hoursPerDay: 8, wastePct: 0 })),
    [set],
  );
  return (
    <>
      <div className="hero-canvas">
        <Viewer design={set} env="studio" interactive={false} autoRotate post fitScale={0.66} viewDir={[0.62, 0.62, 1]} />
      </div>
      <div className="float-cost">
        <span>Build estimate · table + 4 chairs</span>
        <strong>{money(solo.totals.all, "USD")}</strong>
        <em>{solo.calendarDays.toFixed(1)} days solo · {team3.calendarDays.toFixed(1)} days with 3</em>
      </div>
    </>
  );
}
