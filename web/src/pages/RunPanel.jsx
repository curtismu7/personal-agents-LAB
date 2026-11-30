import RunObservabilityPanel from "../run-observability/RunObservability.jsx";
import "../run-observability/run-observability.css";

// Rule 27: what the last run left behind, read from the lab's own mock (every row `simulated`). The shared panel; nothing here re-builds it.
export function RunObservability({ lab }) {
  const { obs, info } = lab;
  return (
    <section aria-label="What this run left behind" data-testid="run-observability" className="stack">
      <RunObservabilityPanel record={obs?.record ?? null} source={info?.source || "mock"} streams={obs?.streams} />
    </section>
  );
}
