import { afterEach, describe, expect, it } from "vitest";
import { createHost, buildSteps, Readers } from "./storyWiring.js";
import { STEPS } from "./storyScript.js";

const fire = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));
let hosts = [];
const mk = (opts) => { const h = createHost({ settleMs: 0, ...opts }); hosts.push(h); return h; };
afterEach(() => { hosts.forEach((h) => h.dispose()); hosts = []; document.body.innerHTML = ""; window.location.hash = ""; });

describe("Story host", () => {
  it("counts runs: in flight between start and end, mark/runStarted, onRun is told, and unsubscribes", () => {
    const h = mk(); const seen = []; const off = h.onRun(() => seen.push(h.runInFlight()));
    const m = h.mark();
    expect(h.runInFlight()).toBe(false); expect(h.runStarted(m)).toBe(false);
    fire("pal:run-start"); expect(h.runInFlight()).toBe(true); expect(h.runStarted(m)).toBe(true);
    fire("pal:run-end", { ok: true }); expect(h.runInFlight()).toBe(false);
    expect(seen).toEqual([true, false]);
    off(); fire("pal:run-start"); fire("pal:run-end", { ok: true });
    expect(seen.length).toBe(2);
  });

  it("waitForRun resolves ok after the run ends, fails when the request failed, and is told about a Reset", async () => {
    const h = mk();
    const m1 = h.mark(); const p1 = h.waitForRun(m1, 1000); fire("pal:run-start"); fire("pal:run-end", { ok: true });
    expect(await p1).toEqual({ ok: true });
    const m2 = h.mark(); const p2 = h.waitForRun(m2, 1000); fire("pal:run-start"); fire("pal:run-end", { ok: false });
    expect((await p2).ok).toBe(false);
    const m3 = h.mark(); const p3 = h.waitForRun(m3, 1000); fire("pal:reset");
    expect((await p3).reason).toMatch(/reset/);
    const p4 = h.waitForRun(h.mark(), 20);
    expect((await p4).reason).toMatch(/did not finish in time/);
  });

  it("send ticks each checkbox first, then presses the page's own button with an untrusted click", async () => {
    document.body.innerHTML = '<input type="checkbox" data-testid="optin-ops"><button data-testid="go">Go</button>';
    const clicks = []; document.querySelector("[data-testid=go]").addEventListener("click", (e) => clicks.push([e.isTrusted, document.querySelector("[data-testid=optin-ops]").checked]));
    await mk().send({ prompt: { press: "[data-testid=go]", ticks: ["[data-testid=optin-ops]"] } });
    expect(clicks).toEqual([[false, true]]);
  });

  it("send waits for a button that is not rendered yet and gives up with a message when it never is", async () => {
    const h = mk();
    setTimeout(() => { document.body.innerHTML = '<button data-testid="late">x</button>'; }, 150);
    await h.send({ prompt: { press: "[data-testid=late]" } });
    await expect(h.send({ prompt: { press: "[data-testid=never]" } })).rejects.toThrow(/not available/);
  }, 10000);

  it("switchTab sets the address once and never re-sets it", () => {
    const h = mk(); h.switchTab("discover"); expect(window.location.hash).toBe("#discover");
    h.switchTab("discover"); expect(window.location.hash).toBe("#discover");
  });

  it("readers fill the live values from the page", () => {
    document.body.innerHTML = '<p data-testid="enrolled-count">11 of 12 devices</p><p data-testid="run-headline">Run 1: 18 findings</p><p data-testid="outcome-summary">Would block: 3</p>';
    expect(Readers.enrolled(document).enrolled).toBe("11 of 12 devices");
    expect(Readers.headline(document).headline).toMatch(/Run 1/);
    expect(Readers.outcomes(document).outcomes).toMatch(/Would block: 3/);
  });
});

describe("Story steps", () => {
  const steps = (h) => buildSteps({ captions: {}, host: h });
  it("one engine step per script entry, in order, each bubble with a target and each prompt with a button and its ticks", () => {
    const h = mk(); const s = steps(h);
    expect(s.map((x) => x.key)).toEqual(STEPS.map((x) => x.key));
    expect(s.filter((x) => x.prompt).map((x) => x.key)).toEqual(["enroll_prompt", "discover_prompt", "enforce_prompt"]);
    expect(s.find((x) => x.key === "enforce_prompt").prompt.ticks).toEqual(["[data-testid=optin-ops]"]);
    for (const x of s.filter((y) => y.type === "bubble")) expect(x.target, x.key).toBeTruthy();
  });

  it("a bubble whose claim the page does not show has no target (it is skipped): the Linux-laptop bubbles need the laptop to be unenrolled, the done bubbles need their result", () => {
    const h = mk(); const s = steps(h);
    const t = (k) => { const x = s.find((y) => y.key === k).target; return typeof x === "function" ? x() : document.querySelector(x); };
    expect(t("enroll_link")).toBeNull(); expect(t("discover_done")).toBeNull(); expect(t("enforce_done")).toBeNull();
    document.body.innerHTML = '<div data-testid="device-dev-box-01"></div><span data-testid="status-dev-box-01">Not enrolled</span><p data-testid="enrolled-count">11 of 12</p>';
    expect(t("enroll_link")).not.toBeNull(); expect(t("enroll_done")).not.toBeNull();
    document.body.innerHTML = '<div data-testid="device-dev-box-01"></div><span data-testid="status-dev-box-01">Enrolled via Intune</span><p data-testid="enrolled-count">12 of 12</p>';
    expect(t("enroll_link")).toBeNull(); expect(t("enroll_done")).toBeNull();
    document.body.innerHTML = '<div data-testid="group-ops" data-mode="audit"><button data-testid="mode-ops-enforce"></button></div>';
    expect(t("enforce_groups")).not.toBeNull();
    document.body.innerHTML = '<div data-testid="group-ops" data-mode="enforce"><p data-testid="group-outcomes-ops">x</p></div>';
    expect(t("enforce_groups")).toBeNull(); expect(t("enforce_done")).not.toBeNull();
  });
});
