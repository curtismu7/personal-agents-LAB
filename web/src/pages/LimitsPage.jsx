import { Card } from "../components/Bits.jsx";
import { visible } from "../safeText";

// What the deck says versus what is this lab's model. The lists come from the server (banner.js, the same text the modal draws on); nothing is written here.
export default function LimitsPage({ lab }) {
  const { info } = lab;
  const List = ({ items, testId }) => <ul className="plain" data-testid={testId}>{items.map((t) => <li key={t}>{visible(t)}</li>)}</ul>;
  return (
    <div className="stack">
      <div className="cols">
        <Card tone="warn" kicker="Ping claims, UNVERIFIED on our tenant" title="What the release deck says" testId="limits-sourced">
          <p className="muted">Source: {visible(info.sourceName)}. The wording below is ours; the deck is not copied.</p>
          <List items={info.sourced} testId="limits-sourced-list" />
          <p className="muted">These are the only product claims in the lab, and each is UNVERIFIED on our tenant. Nothing else on any page is a Ping statement.</p>
        </Card>
        <Card tone="warn" kicker="UNVERIFIED" title="Not in the deck: this lab's own model" testId="limits-model">
          <List items={info.labModel} testId="limits-model-list" />
        </Card>
      </div>
      <Card tone="warn" kicker="UNVERIFIED" title="What the lab does not know" testId="limits-unverified">
        <List items={info.unverified} testId="limits-unverified-list" />
        <p className="muted">Each of these is the lab's own choice, shown so it can be checked against a real tenant. None is claimed to match the product.</p>
      </Card>
      <Card tone="neutral" kicker="Real mode" title="Mock is the only mode: Real needs the owner's Endpoint Controller" testId="limits-real">
        <p data-testid="limits-real-reason">{visible(info.realReason)}</p>
        <p className="muted">The Real button in the header shows a lock and is not pressable; the server answers 409 with the same words if it is asked anyway.</p>
      </Card>
    </div>
  );
}
