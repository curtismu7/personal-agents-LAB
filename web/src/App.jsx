import { Suspense, lazy, useEffect, useRef, useState } from "react";
import TopMenu, { applyFontSize } from "./top-menu/TopMenu.jsx";
import TalkTrackDialog from "./talk-track/TalkTrackDialog.jsx";
import AboutDialog from "./about/AboutDialog.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";
import StoryToggle, { storyKey } from "./story/StoryToggle.jsx";
import { StoryBoundary } from "./StoryBoundary.jsx";
import PresenterSay from "./components/PresenterSay.jsx";
import useLab from "./hooks/useLab";
import EnrollPage from "./pages/EnrollPage.jsx";
import DiscoverPage from "./pages/DiscoverPage.jsx";
import EnforcePage from "./pages/EnforcePage.jsx";
import ScenariosPage from "./pages/ScenariosPage.jsx";
import DiagramPage from "./pages/DiagramPage.jsx";
import StoriesPage from "./pages/StoriesPage.jsx";
import LimitsPage from "./pages/LimitsPage.jsx";
import { visible } from "./safeText";
import { FORGOTTEN_EVENT } from "./workspace";

// Story mode is loaded only when the viewer switches it on, so Demo mode does not pay for it.
const StoryRoot = lazy(() => import("./StoryRoot.jsx"));
export const STORY_PREFIX = "pal";

export const PAGES = [
  { id: "enroll", label: "Enroll", View: EnrollPage },
  { id: "discover", label: "Discover", View: DiscoverPage },
  { id: "enforce", label: "Enforce", View: EnforcePage },
  { id: "scenarios", label: "Scenarios", View: ScenariosPage },
  { id: "diagram", label: "Diagram", View: DiagramPage },
  { id: "stories", label: "Stories", View: StoriesPage },
  { id: "limits", label: "Limits", View: LimitsPage },
];
// The Real-or-mock modal's lines (it replaces the old simulation banner). The server still sends its own `banner` in /api/info (server tests and the doctor pin it); the page no longer reads it.
export const MODE_LINES = {
  mock: "Everything here is simulated: an invented fleet, invented AI apps, six sensors, enforcement and onboarding links, with no Endpoint Controller and no network call. Every product statement comes from one deck and is UNVERIFIED on our tenant; the rest is this lab's own model.",
  real: "Real needs the owner's Endpoint Controller, which this lab does not have, so it stays simulated. Everything on this page is still the lab's own model and UNVERIFIED.",
};
export const REAL_HINT = "Owner only: Real needs the owner's Endpoint Controller. This lab stays simulated.";
// One line per page above the content.
const PAGE_INTRO = {
  enroll: (cast) => `Get the agent onto the devices without visiting them: the device manager pushes a one-time link and the agent registers at startup.${cast?.castBrand ? ` An invented fleet at ${cast.castBrand}.` : ""}`,
  discover: () => "Run the six sensors, then read what policy would do with each finding. Every group starts in audit, so nothing here is blocked until a group opts in.",
  enforce: () => "Choose, per group, what happens: Off, Audit or Enforce, and an action per AI app. Enforcement is opt-in and acts only through a surface that can reach the finding.",
  scenarios: () => "Ten scenarios, each with hand-written expected results. A scenario runs on its own copy of the fleet.",
  diagram: () => "From the device manager to the enforcement surfaces, drawn from diagram-studio data. Drag the boxes, Simulate the arrows, Reset puts everything back.",
  stories: () => "Ten stories as data, told for an invented company. Each one opens the scenario it teaches. The talk track is the script behind them.",
  limits: () => "What the deck says (UNVERIFIED on our tenant) and what is this lab's own model. Real mode needs the owner's Endpoint Controller.",
};
// Which talk-track items the presenter sees on each page (ids from the server's talkTrack).
const PRESENTER_TALK = {
  enroll: ["before-you-start", "S07", "S10"], discover: ["S01", "S02", "S03"], enforce: ["S04", "S06", "S08", "S09"],
  diagram: ["what-is-simulated-and-what-is-not"], limits: ["what-is-simulated-and-what-is-not"], stories: ["before-you-start"],
};
const THEME_KEY = "pal.theme";
const FONT_KEY = "pal.font";
const THEMES = ["auto", "light", "dark"];
function initialTheme() { try { const v = localStorage.getItem(THEME_KEY); if (THEMES.includes(v)) return v; } catch { /* storage blocked */ } return "auto"; }
function initialFont() { try { const f = localStorage.getItem(FONT_KEY); return ["S", "M", "L"].includes(f) ? f : "M"; } catch { return "M"; } }
const writeStored = (k, v) => { try { localStorage.setItem(k, v); } catch { /* not remembered */ } };
// "#scenarios/<id>" opens the Scenarios page and runs that scenario: the page is the part before the slash.
const pageFromHash = () => { const h = window.location.hash.replace("#", "").split("/")[0]; return PAGES.some((p) => p.id === h) ? h : "enroll"; };

export default function App() {
  const lab = useLab();
  const [page, setPage] = useState(pageFromHash());
  const [presenter, setPresenter] = useState(false);
  const [talkOpen, setTalkOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [storyOn, setStoryOn] = useState(false);
  const [toggleKey, setToggleKey] = useState(0);
  const [theme, setTheme] = useState(initialTheme);
  const [fontStep, setFontStep] = useState(initialFont);
  const [resetMsg, setResetMsg] = useState("");
  const [forgotten, setForgotten] = useState(false);
  const forgottenRef = useRef(lab.workspaceForgotten);
  forgottenRef.current = lab.workspaceForgotten;

  useEffect(() => { if (theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; }, [theme]);
  // The server forgot this tab's workspace (the 20-workspace cap, a restart) and built a fresh one: say so, and show the defaults.
  const clearRef = useRef(null);
  clearRef.current = () => clearScenarioHash();
  useEffect(() => { const on = () => { setForgotten(true); clearRef.current(); forgottenRef.current(); }; window.addEventListener(FORGOTTEN_EVENT, on); return () => window.removeEventListener(FORGOTTEN_EVENT, on); }, []);
  useEffect(() => { applyFontSize(fontStep); try { localStorage.setItem(FONT_KEY, fontStep); } catch { /* not remembered */ } }, [fontStep]);
  useEffect(() => { const on = () => setPage(pageFromHash()); window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  useEffect(() => {
    const on = (e) => {
      // Only a plain "p": not with ctrl, meta or alt (browser and OS shortcuts), not a held key, and not while typing or on a control.
      if (e.target && (/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(e.target.tagName) || e.target.isContentEditable)) { if (e.key !== "Escape") return; }
      if ((e.key === "p" || e.key === "P") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) setPresenter((v) => !v);
      else if (e.key === "Escape") setPresenter(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const pickTheme = (next) => { try { if (next === "auto") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, next); } catch { /* not remembered */ } setTheme(next); };
  const select = (id) => { setPage(id); try { window.history.replaceState(null, "", `#${id}`); } catch { /* ignore */ } };
  // A scenario in the address ("#scenarios/<id>") runs when the page is opened that way. Anything that restarts the page (Reset, a mode switch, a
  // vertical change) leaves only the page in the address, so the remount does not run the scenario again.
  const clearScenarioHash = () => { try { window.history.replaceState(null, "", `#${page}`); } catch { /* ignore */ } };
  const switchMode = async (source) => { if (source !== lab.source) clearScenarioHash(); return lab.switchMode(source); };
  const pickVertical = (v) => { clearScenarioHash(); lab.setVertical(v); };
  const reset = async () => {
    clearScenarioHash();
    setForgotten(false);
    const ok = await lab.reset();
    setResetMsg(ok ? "Reset: every device is unenrolled, every group is back in audit with the starter policy, links and findings are cleared, the lab clock is at zero and the diagram is back in place." : "Reset failed on the server; the view was reloaded.");
  };
  // Exit in the Story bar: back to Demo, remembered, and ?story=1 dropped from the address so a reload stays in Demo.
  // Two toggles (the bar's, and a phone one under it) share the stored choice: a change remounts both so they agree.
  useEffect(() => { const on = () => setToggleKey((k) => k + 1); window.addEventListener("story:view", on); return () => window.removeEventListener("story:view", on); }, []);
  const leaveStory = () => {
    writeStored(storyKey(STORY_PREFIX), "demo");
    try { const u = new URL(window.location.href); if (u.searchParams.has("story")) { u.searchParams.delete("story"); window.history.replaceState(null, "", u); } } catch { /* no address to tidy */ }
    setToggleKey((k) => k + 1);
  };

  const { source, story, info, fleet, found } = lab;
  const ready = story && info && fleet && found;
  const View = PAGES.find((p) => p.id === page).View;
  const sc = lab.last?.kind === "scenario" ? story?.stories.find((s) => s.scenario === lab.last.scenarioId) : null;
  const say = !story ? [] : page === "scenarios" ? story.talkTrack.filter((x) => x.id === (sc ? sc.id : "before-you-start")) : story.talkTrack.filter((x) => (PRESENTER_TALK[page] || []).includes(x.id));
  const nav = (
    <nav className="labnav" aria-label="Lab sections">
      {PAGES.map((p) => <a key={p.id} href={`#${p.id}`} aria-current={page === p.id ? "page" : undefined} onClick={(e) => { e.preventDefault(); select(p.id); }}>{p.label}</a>)}
    </nav>
  );

  return (
    <div className={`app${presenter ? " app--presenter" : ""}`}>
      <header className="shell-bar">
        <span className="shell-brand">
          <span className="brand-mark" aria-hidden="true">◆</span>
          <span className="shell-brand__text">
            <h1 className="shell-brand__name" title={visible(story?.name || "Personal Agents LAB")}>{visible(story?.name || "Personal Agents LAB")}</h1>
          </span>
        </span>
        <TopMenu
          mode={info ? { value: source === "real" ? "real" : "mock", onChange: switchMode, realAvailable: info.realAvailable === true, realHint: REAL_HINT } : undefined}
          vertical={{ value: lab.vertical || story?.vertical || "airlines", onChange: pickVertical, options: story ? story.verticals.map((v) => v.id) : ["airlines"] }}
          theme={{ value: theme, onChange: pickTheme }}
          fontSize={{ value: fontStep, onChange: setFontStep }}
          present={{ active: presenter, onToggle: () => setPresenter((v) => !v), label: "Present (P)" }}
          talkTrack={{ active: talkOpen, onToggle: () => setTalkOpen((v) => !v) }}
          shelf={{ credentials: "same-origin" }}
          help={{ href: "https://github.com/curtismu7/personal-agents-LAB#readme" }}
          version={info?.version ? `v${info.version}` : null}
          onVersion={() => setAboutOpen((v) => !v)}
          onReset={reset}
          extra={!presenter ? <StoryToggle key={toggleKey} prefix={STORY_PREFIX} onChange={setStoryOn} /> : undefined}
        >
          {nav}
        </TopMenu>
      </header>
      <main className="page">
        {lab.modeError && <p className="field-error" role="alert" data-testid="mode-error-banner">{lab.modeError}</p>}
        {lab.error && (
          <div className="field-error" role="alert" data-testid="load-error">
            <p>Could not load the lab ({lab.error}). Is the server running?</p>
            <button type="button" onClick={lab.reload} data-testid="retry">Try again</button>
          </div>
        )}
        {forgotten && (
          <p className="reset-note" role="status" data-testid="workspace-forgotten">
            The server forgot this workspace; the lab was reset to its defaults. <button type="button" onClick={() => setForgotten(false)} data-testid="workspace-forgotten-dismiss">Dismiss</button>
          </p>
        )}
        <p className={resetMsg ? "reset-note" : "sr-only"} role="status" aria-live="polite" data-testid="reset-note">{resetMsg}</p>
        {!presenter && <div className="story-phone"><StoryToggle key={`phone-${toggleKey}`} prefix={STORY_PREFIX} onChange={setStoryOn} /></div>}
        {!presenter && <div className="page-head"><p className="head__intro" data-testid="head-intro">{PAGE_INTRO[page](story?.cast)}</p></div>}
        {presenter && <PresenterSay say={say} heading={null} />}
        <div id={`panel-${page}`}>
          {lab.error && !ready ? null : !ready ? <p className="muted" role="status">Loading...</p> : <View key={`${page}-${lab.epoch}`} lab={lab} />}
        </div>
      </main>
      <ModeModal mode={info ? (source === "real" ? "real" : "mock") : null} lines={MODE_LINES} suppress={storyOn} storageKey="pal-mode" />
      <AboutDialog isOpen={aboutOpen} onClose={() => setAboutOpen(false)} info={info} version={info?.version ? `v${info.version}` : ""} />
      <TalkTrackDialog isOpen={talkOpen} onClose={() => setTalkOpen(false)} talk={(story?.talkTrack ?? []).map((t) => ({ ...t, title: visible(t.title), say: visible(t.say) }))} />
      {storyOn && !presenter ? (
        <StoryBoundary onExit={leaveStory}>
          <Suspense fallback={null}>
            <StoryRoot onExit={leaveStory} prefix={STORY_PREFIX} />
          </Suspense>
        </StoryBoundary>
      ) : null}
    </div>
  );
}
