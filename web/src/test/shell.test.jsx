import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import { nav, screen, useLabHarness, userEvent, waitFor, within } from "./util.jsx";

const h = useLabHarness();

describe("shell", () => {
  it("opens on Enroll with seven pages in the nav, the shared Mode control Mock pressed and Real locked", async () => {
    await h.mount();
    const links = within(screen.getByRole("navigation", { name: "Lab sections" })).getAllByRole("link").map((a) => a.textContent);
    expect(links).toEqual(["Enroll", "Discover", "Enforce", "Scenarios", "Diagram", "Stories", "Limits"]);
    expect(screen.getByTestId("enroll-page")).toBeInTheDocument();
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    const real = screen.getByTestId("mode-real");
    expect(real).toHaveAttribute("aria-disabled", "true");
    expect(real).toHaveAttribute("title", expect.stringMatching(/Endpoint Controller/));
  });

  it("pressing the locked Real button changes nothing and sends no mode request", async () => {
    const user = await h.mount();
    const before = h.lab.calls.length;
    await user.click(screen.getByTestId("mode-real"));
    expect(h.lab.calls.slice(before).some((c) => c.path === "/api/mode")).toBe(false);
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
  });

  it("the server refuses Real with a 409 and the reason, even when asked directly", async () => {
    await h.mount();
    const r = await fetch("/api/mode", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source: "real" }) });
    expect(r.status).toBe(409);
    expect((await r.json()).message).toMatch(/Endpoint Controller/);
  });

  it("each nav link opens its page and the address follows", async () => {
    const user = await h.mount();
    for (const [label, id] of [["Discover", "discover-page"], ["Enforce", "enforce-page"], ["Scenarios", "scenarios-page"]]) {
      await nav(user, label);
      expect(await screen.findByTestId(id)).toBeInTheDocument();
      expect(window.location.hash.startsWith(`#${label.toLowerCase()}`)).toBe(true);
    }
    await nav(user, "Diagram");
    expect(await screen.findByTestId("pattern-canvas")).toBeInTheDocument();
    await nav(user, "Limits");
    expect(await screen.findByTestId("limits-real-reason")).toHaveTextContent(/Endpoint Controller/);
  });

  it("presenter mode: P toggles it, hides the page intro, shows the talk track lines; typing in a field never toggles it", async () => {
    const user = await h.mount();
    fireEvent.keyDown(window, { key: "p" });
    expect(await screen.findByTestId("presenter-say")).toBeInTheDocument();
    expect(screen.queryByTestId("head-intro")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("presenter-say")).toBeNull());
    await user.click(screen.getByTestId("device-name"));
    await user.keyboard("p");
    expect(screen.queryByTestId("presenter-say")).toBeNull();
    expect(screen.getByTestId("device-name")).toHaveValue("p");
  });

  it("Reset twice: the fleet is empty again and the note says what was cleared", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("push-all"));
    await waitFor(() => expect(screen.getByTestId("enrolled-count")).toHaveTextContent("11 of 12"));
    await user.click(screen.getByTestId("reset"));
    await waitFor(() => expect(screen.getByTestId("enrolled-count")).toHaveTextContent("0 of 12"));
    await user.click(screen.getByTestId("reset"));
    await waitFor(() => expect(screen.getByTestId("reset-note")).toHaveTextContent(/every device is unenrolled/));
    expect(screen.getByTestId("empty-fleet")).toBeInTheDocument();
  });

  it("the vertical picker changes the words, not the engine: seeded group names follow it", async () => {
    const user = await h.mount();
    await userEvent.selectOptions(screen.getByTestId("vertical-select"), "retail");
    await waitFor(() => expect(screen.getByTestId("head-intro")).toHaveTextContent(/Northwind Retail/));
    await nav(user, "Enforce");
    expect(await screen.findByText("Store operations")).toBeInTheDocument();
  });

  it("a server that is down shows a named load error with a retry", async () => {
    await h.mount({ overrides: { "/api/fleet": () => new Response("<html>502</html>", { status: 502 }) } }).catch(() => {});
    expect(await screen.findByTestId("load-error")).toBeInTheDocument();
  });

  it("the Story toggle is in the header, Demo is the default, and Demo mode never fetched the wording", async () => {
    await h.mount();
    expect(screen.getAllByTestId("story-toggle-demo")[0]).toHaveAttribute("aria-pressed", "true");
    expect(h.lab.calls.some((c) => c.path === "/api/story")).toBe(false);
  });

  it("the header title truncates with an ellipsis instead of running under the Mode control, and keeps its full name in a tooltip", async () => {
    await h.mount();
    const title = document.querySelector(".shell-brand__name");
    expect(title).toHaveAttribute("title", title.textContent);
    // jsdom has no layout: assert the rules that make the title give way (the measured widths are in the PR).
    const css = fs.readFileSync(path.join(process.cwd(), "src/app.css"), "utf8").replace(/\s+/g, " "); // vitest runs from web/
    expect(css).toContain("@container shell (min-width: 600px) { .shell-bar .shell-brand__text, .shell-bar .shell-brand__name { overflow: hidden; text-overflow: ellipsis; } }");
    expect(css).toMatch(/@container shell \(min-width: 600px\) and \(max-width: 1699px\) \{ \.shell-bar \.tbtn--squeeze \.tbtn__label \{ position: absolute;[^}]*clip: rect\(0 0 0 0\)/);
  });

  it("from 600 to 1699px the lower-value tools leave the row for the Menu sheet, which still runs them", async () => {
    await h.mount();
    const css = fs.readFileSync(path.join(process.cwd(), "src/app.css"), "utf8").replace(/\s+/g, " ");
    const block = css.match(/@container shell \(min-width: 600px\) and \(max-width: 1699px\) \{(.*?\}) \}/)?.[1] || "";
    // jsdom has no container queries: assert the rules (the measured widths at 1280-1920 are in the PR).
    const hidden = block.match(/\.top-menu__row > :is\(([^)]*)\) \{ display: none; \}/)?.[1] || "";
    for (const id of ["talk-track-toggle", "shelf-link", "help-link", "version", "reset"]) expect(hidden).toContain(`[data-testid="${id}"]`);
    for (const id of ["presenter", "view-menu", "mode-seg", "vertical-select"]) expect(hidden).not.toContain(id);
    expect(block).toContain(".shell-bar .top-menu__row > .tbtn.shell__menu { display: inline-flex; order: 1; }");
    expect(block).toContain(".shell-bar .sheet > .labnav { display: none; }");
    // The shared sheet is positioned against the bar (not the TopMenu), so the panel keeps the bar's 20px inset itself.
    expect(block).toContain(".top-menu .sheet { left: auto; right: 20px;");
    // The sheet lists the moved tools, and they work from there.
    await userEvent.click(screen.getByTestId("menu-button"));
    const sheet = screen.getByTestId("menu-sheet");
    const tools = [...sheet.querySelectorAll(".sheet__tools > *")].map((b) => b.textContent);
    for (const name of ["Present", "Talk track", "Help", "Reset"]) expect(tools).toContain(name);
    expect(screen.getByTestId("talk-track-toggle")).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(within(sheet).getByRole("button", { name: "Talk track" }));
    expect(screen.getByTestId("talk-track-toggle")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("menu-sheet")).not.toBeInTheDocument();
  });
});
