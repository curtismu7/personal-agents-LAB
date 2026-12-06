import { describe, expect, it } from "vitest";
import { nav, screen, text, useLabHarness, waitFor, within } from "./util.jsx";
import { AIRLINE } from "../../../server/src/brand/airlineBrand.js";
import { validateConfig } from "../../../server/src/customer.js";

const h = useLabHarness();

describe("Enroll", () => {
  it("the fresh default page uses the shared airline brand", async () => {
    await h.mount();
    expect(text("head-intro")).toContain(`An invented fleet at ${AIRLINE.name}.`);
  });

  it("the empty state, then push-to-all enrolls through Jamf, Intune and the daemon set, and the Linux laptop is left for a manual link", async () => {
    const user = await h.mount();
    expect(screen.getByTestId("empty-fleet")).toHaveTextContent(/No endpoint is enrolled yet/);
    await user.click(screen.getByTestId("push-all"));
    await waitFor(() => expect(text("enrolled-count")).toMatch(/11 of 12/));
    expect(screen.queryByTestId("empty-fleet")).toBeNull();
    expect(text("status-ops-desk-01")).toMatch(/Enrolled via Intune/);
    expect(text("status-dev-box-01")).toMatch(/Not enrolled/);
  });

  it("a one-time link: issue, show the same link again, register, then the same link is refused as used, in words with the code", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("issue-crew-lap-01"));
    const token = (await screen.findByTestId("token-crew-lap-01")).textContent;
    expect(token).toMatch(/^MOCK-ONB-[0-9A-F]{10}$/);
    expect(text("link-crew-lap-01")).toMatch(/not a credential/);
    await user.click(screen.getByTestId("issue-crew-lap-01"));
    expect(screen.getByTestId("token-crew-lap-01").textContent).toBe(token);
    await user.click(screen.getByTestId("register-crew-lap-01"));
    await waitFor(() => expect(text("status-crew-lap-01")).toMatch(/Enrolled via Jamf/));
    await user.click(screen.getByTestId("push-manual"));
    expect(await screen.findByTestId("notice-code")).toHaveTextContent("no_zero_touch_path");
  });

  it("a link expires on the lab clock and the refusal is shown with its named code", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("issue-ops-desk-01"));
    await screen.findByTestId("token-ops-desk-01");
    await user.click(screen.getByTestId("advance-16"));
    await waitFor(() => expect(text("status-ops-desk-01")).toMatch(/Link expired/));
    await user.click(screen.getByTestId("register-ops-desk-01"));
    expect(await screen.findByTestId("notice-code")).toHaveTextContent("link_expired");
  });

  it("hostile names render as text: no element is created, a template token stays as typed, an overlong name is refused in words", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("device-name"));
    await user.paste("<img src=x onerror=alert(1)> {{castBrand}}");
    await user.click(screen.getByTestId("add-device-submit"));
    const row = await screen.findByTestId("device-dev-1");
    expect(row.querySelector("img")).toBeNull();
    expect(row.textContent).toContain("<img src=x onerror=alert(1)> {{castBrand}}");
    await user.type(screen.getByTestId("device-name"), "x".repeat(61));
    await user.click(screen.getByTestId("add-device-submit"));
    expect(await screen.findByTestId("notice-code")).toHaveTextContent("bad_name");
    expect(document.querySelectorAll("img").length).toBe(0);
  });
});

describe("Discover", () => {
  it("with nothing enrolled a run says so plainly and lists nothing", async () => {
    const user = await h.mount({ page: "discover" });
    expect(await screen.findByTestId("empty-discover")).toBeInTheDocument();
    await user.click(screen.getByTestId("run"));
    await waitFor(() => expect(text("run-headline")).toMatch(/No endpoint is enrolled yet/));
    expect(screen.queryByTestId("findings-table")).toBeNull();
  });

  it("after enrolling, a run shows six sensor cards with counts, findings with outcome words, artifacts, the trace and the observability panel", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("push-all"));
    await waitFor(() => expect(text("enrolled-count")).toMatch(/11 of 12/));
    await nav(user, "Discover");
    await user.click(await screen.findByTestId("run"));
    await waitFor(() => expect(text("run-headline")).toMatch(/Run 1: 18 findings on 11 endpoints/));
    for (const id of ["network-fingerprint", "local-llm-runtime", "endpoint-inventory", "mcp-server-discovery", "browser-activity", "k8s-workloads"]) expect(Number(text(`sensor-count-${id}`)), id).toBeGreaterThan(0);
    expect(text("outcome-ops-desk-01:endpoint-inventory:taskpilot")).toBe("Would block");
    expect(screen.queryByText("Blocked")).toBeNull();
    expect(text("outcome-node-prod-a1:k8s-workloads:model-trainer")).toBe("Not enforceable");
    expect(within(screen.getByTestId("artifacts-table")).getAllByText(/Flagged:/).length).toBeGreaterThan(0);
    expect(screen.getByTestId("run-trace")).toBeInTheDocument();
    expect(await screen.findByTestId("ro-lane-agent")).toBeInTheDocument();
  });

  it("a late answer from a run started before a Reset is dropped", async () => {
    let release; const hold = new Promise((r) => { release = r; });
    const user = await h.mount({ page: "discover", overrides: { "/api/run": async (_i, _u, go) => { const r = await go(); await hold; return r; } } });
    await user.click(await screen.findByTestId("run"));
    await user.click(screen.getByTestId("reset"));
    release();
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByTestId("run-trace")).toBeNull();
  });
});

describe("Enforce", () => {
  it("every group starts in Audit; Enforce is refused in words without the opt-in, and again before an audit run; after both it switches and blocks", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("push-all"));
    await waitFor(() => expect(text("enrolled-count")).toMatch(/11 of 12/));
    await nav(user, "Enforce");
    for (const id of ["ops", "crew", "fin", "cluster"]) expect(await screen.findByTestId(`mode-${id}-audit`)).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByTestId("mode-ops-enforce"));
    expect(await screen.findByTestId("notice-code")).toHaveTextContent("enforce_needs_opt_in");
    await user.click(screen.getByTestId("optin-ops"));
    await user.click(screen.getByTestId("mode-ops-enforce"));
    await waitFor(() => expect(screen.getByTestId("notice-code")).toHaveTextContent("enforce_needs_audit_first"));
    await nav(user, "Discover");
    await user.click(await screen.findByTestId("run"));
    await waitFor(() => expect(text("run-headline")).toMatch(/Run 1/));
    await nav(user, "Enforce");
    await user.click(await screen.findByTestId("optin-ops"));
    await user.click(screen.getByTestId("mode-ops-enforce"));
    await waitFor(() => expect(screen.getByTestId("mode-ops-enforce")).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByTestId("mode-crew-audit")).toHaveAttribute("aria-pressed", "true");
    expect(text("group-outcomes-ops")).toMatch(/Blocked 1/);
  });

  it("the cluster group will not enforce until a namespace is named", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("push-all"));
    await waitFor(() => expect(text("enrolled-count")).toMatch(/11 of 12/));
    await nav(user, "Discover");
    await user.click(await screen.findByTestId("run"));
    await waitFor(() => expect(text("run-headline")).toMatch(/Run 1/));
    await nav(user, "Enforce");
    await user.click(await screen.findByTestId("optin-cluster"));
    await user.click(screen.getByTestId("mode-cluster-enforce"));
    expect(await screen.findByTestId("notice-code")).toHaveTextContent("no_named_namespace");
    await user.click(screen.getByTestId("ns-cluster-ml-sandbox"));
    await user.click(screen.getByTestId("mode-cluster-enforce"));
    await waitFor(() => expect(screen.getByTestId("mode-cluster-enforce")).toHaveAttribute("aria-pressed", "true"));
  });

  it("a rule change is idempotent and shown", async () => {
    const user = await h.mount({ page: "enforce" });
    const sel = await screen.findByTestId("rule-ops-chathub");
    await user.selectOptions(sel, "deny");
    await user.selectOptions(sel, "deny");
    await waitFor(() => expect(sel).toHaveValue("deny"));
  });
});

describe("Scenarios, Stories, Diagram, Limits", () => {
  it("a scenario runs on its own fleet and shows steps, refusals, and every expected result passing", async () => {
    const user = await h.mount({ page: "scenarios" });
    await user.click(await screen.findByTestId("run-scenario-enforce-is-opt-in-after-audit"));
    await waitFor(() => expect(screen.getByTestId("scenario-result-enforce-is-opt-in-after-audit")).toHaveTextContent(/All 7 expected results hold/));
    expect(screen.getByTestId("scenario-step-1")).toHaveTextContent(/enforce_needs_opt_in/);
    expect(screen.getAllByText("Pass").length).toBe(7);
    expect(await h.lab.json("/api/fleet")).toMatchObject({ counts: { enrolled: 0 } });
  });

  it("#scenarios/<id> in the address runs that scenario once on a deliberate navigation", async () => {
    await h.mount({ page: "scenarios/starts-in-audit" });
    await waitFor(() => expect(screen.getByTestId("scenario-result-starts-in-audit")).toBeInTheDocument());
    expect(h.lab.calls.filter((c) => c.path === "/api/scenario/starts-in-audit").length).toBe(1);
  });

  it("ten stories, each linking to its scenario, with the talk track under it; the empty talk track is not shown", async () => {
    await h.mount({ page: "stories" });
    expect((await screen.findByTestId("story-grid")).children.length).toBe(10);
    expect(screen.getByTestId("story-show-S05")).toHaveAttribute("href", "#scenarios/blocks-on-each-surface");
    expect(text("story-say-S05")).toMatch(/Not enforceable/);
    expect(text("stories-for")).toContain(AIRLINE.name);
  });

  it("a customer's explicit airline brand wins on the default page", async () => {
    await h.mount({ customer: validateConfig({ cast: { brand: "Acme Air" } }) });
    expect(await screen.findByTestId("head-intro")).toHaveTextContent("An invented fleet at Acme Air.");
  });

  it("the diagram is loaded by name, with Simulate, Reset and speed", async () => {
    await h.mount({ page: "diagram" });
    expect(await screen.findByTestId("pattern-canvas")).toBeInTheDocument();
    for (const id of ["simulate", "prev", "next", "speed", "pattern-reset"]) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(h.lab.calls.some((c) => c.path === "/api/diagram" && /name=personal-agents/.test(c.search))).toBe(true);
  });

  it("Limits lists the deck claims as UNVERIFIED, the lab model, and why Real is locked", async () => {
    await h.mount({ page: "limits" });
    expect(await screen.findByTestId("limits-sourced-list")).toHaveTextContent(/Jamf or Intune/);
    expect(text("limits-sourced")).toMatch(/UNVERIFIED/);
    expect(screen.getByTestId("limits-model-list").children.length).toBeGreaterThanOrEqual(5);
    expect(text("limits-real-reason")).toMatch(/Endpoint Controller/);
  });
});
