// Every JSON pane is the shared JsonPane (Form | JSON, full view, rule 24); it applies visible() to everything it shows.
import Json from "./JsonPane.jsx";
import { visible } from "../safeText";
export { Json };

export const HOT = ["ok", "outcome", "surface", "mode", "action", "error", "message", "empty", "pass", "traceparent"];

// A status with a word and a state, so meaning never rests on colour alone (patterns section 7).
export function Chip({ state = "none", children, testId, wrap }) {
  return <span className={`tag${wrap ? " tag--wrap" : ""}`} data-state={state} data-testid={testId}>{children}</span>;
}
// The engine's outcome tones (danger, warn, info, neutral) as chip states.
const STATE_OF = { danger: "bad", warn: "warn", info: "info", neutral: "none" };
export const OutcomeChip = ({ outcome, label, tone, testId }) => <Chip state={STATE_OF[tone] || "none"} testId={testId} wrap>{label || outcome}</Chip>;

export const Card = ({ tone, title, kicker, children, testId, className = "" }) => (
  <section className={`card${tone ? ` card--${tone}` : ""} ${className}`.trim()} data-testid={testId}>
    {kicker && <p className="kicker">{kicker}</p>}
    {title && <h2 className="card__title">{title}</h2>}
    {children}
  </section>
);

// A refusal or an error, in words, with its named code. role="alert" only for an error.
export const Notice = ({ notice, onDismiss, testId = "notice" }) => (notice ? (
  <div className="field-error" role="alert" data-testid={testId}>
    <p><strong data-testid={`${testId}-code`}>{visible(notice.code)}</strong>: <span data-testid={`${testId}-message`}>{visible(notice.message)}</span></p>
    {onDismiss && <button type="button" onClick={onDismiss} data-testid={`${testId}-dismiss`}>Dismiss</button>}
  </div>
) : null);

export const Loading = () => <p className="muted" role="status">Loading...</p>;

export const labTime = (ms) => `${Math.round((ms || 0) / 60000)} min`;
export const OS_LABEL = { windows: "Windows", macos: "macOS", linux: "Linux" };
export const MODE_LABEL = { off: "Off", audit: "Audit", enforce: "Enforce" };
export const ACTION_LABEL = { allow: "Allow", warn: "Warn", monitor: "Monitor", deny: "Deny" };
export const CHANNEL_LABEL = { jamf: "Jamf", intune: "Intune", daemonset: "Node-sensor daemon set", manual: "By hand (no MDM)" };
