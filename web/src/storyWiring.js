// Story wiring: the lab's own glue between the shared Story engine (web/src/story/, vendored) and this page. It turns the script (storyScript.js) into
// engine steps and gives the engine a `host` that reads and drives the page: the pages, the run events, the run buttons. It never edits the page's own
// markup; it clicks the page's own buttons with script-made events (isTrusted is false, so Play for me is not mistaken for the viewer's own input).
//
// The page announces runs with pal:run-start and pal:run-end ({ ok }): the push to every device, Run discovery and the switch of a group to Enforce.
// ok is false only when the request itself failed; a refusal the lab explains (a named code) completes, so it is a run that ended ok. pal:reset
// tells a waiting step that Reset emptied the page.

import { STEPS } from './storyScript.js';

const text = (el) => (el && el.textContent ? el.textContent.trim() : '');

export function createHost({ win = window, doc = document, settleMs = 400 } = {}) {
  const runs = { starts: 0, ends: 0, lastOk: true };
  const waiters = new Set();
  const timers = new Set();
  const watchers = new Set();
  const onStart = () => { runs.starts += 1; watchers.forEach((f) => f()); };
  const onEnd = (e) => {
    runs.ends += 1; runs.lastOk = e.detail ? e.detail.ok !== false : true;
    for (const w of [...waiters]) w(runs.lastOk);
    watchers.forEach((f) => f());
  };
  // A Reset empties the page: a step waiting for a run is told so.
  const onReset = () => { for (const w of [...waiters]) w(false, 'The page was reset. Press Next to carry on, or Exit.'); };
  win.addEventListener('pal:run-start', onStart);
  win.addEventListener('pal:run-end', onEnd);
  win.addEventListener('pal:reset', onReset);

  const q = (sel) => doc.querySelector(sel);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  return {
    mode: () => 'mock',
    query: q,
    mark: () => ({ starts: runs.starts, ends: runs.ends }),
    runStarted: (m) => runs.starts > m.starts,
    runInFlight: () => runs.starts > runs.ends,
    onRun: (cb) => { watchers.add(cb); return () => watchers.delete(cb); },
    waitForRun(m, timeoutMs) {
      return new Promise((resolve) => {
        const finish = (r) => { clearTimeout(t); timers.delete(t); waiters.delete(check); resolve(r); };
        // The event that announces the end of a run fires when the fetch resolves, before React draws: wait a settle time before the next step looks for its target.
        const done = (ok, reason) => { if (!ok) { finish({ ok: false, reason: reason || 'The run failed. Press Next to carry on, or Exit.' }); return; } setTimeout(() => finish({ ok: true }), settleMs); };
        const check = (ok, reason) => { if (reason || runs.ends > m.ends) done(ok, reason); };
        const t = setTimeout(() => finish({ ok: false, reason: 'The run did not finish in time. Press Next to carry on, or Exit.' }), timeoutMs);
        timers.add(t);
        if (runs.ends > m.ends) { done(runs.lastOk); return; }
        waiters.add(check);
      });
    },
    prefill() { /* no free-text question in this lab: a prompt step points at the page's own button */ },
    async send(step) {
      const press = step.prompt?.press;
      if (!press) throw new Error('the step has no button to press');
      // The page may still be rendering the panel that holds the button (a page switch): give it a moment.
      for (let i = 0; ; i += 1) {
        const el = q(press);
        if (el && !el.disabled) {
          for (const sel of step.prompt.ticks || []) { const box = q(sel); if (box && !box.checked) box.click(); }
          await sleep(60); // React re-renders with the tick before the button reads it
          q(press).click();
          return;
        }
        if (i >= 20) throw new Error('the button is not available');
        await sleep(100);
      }
    },
    // The step's page: the address is the page (a hashchange swaps it), so Back and Next keep working after the viewer changes page.
    switchTab(tab) {
      const here = win.location.hash.replace('#', '').split('/')[0];
      if (here !== tab) win.location.hash = `#${tab}`;
    },
    assetUrl: () => null,   // no screenshot ships; a slide is text-only
    dispose() { win.removeEventListener('pal:run-start', onStart); win.removeEventListener('pal:run-end', onEnd); win.removeEventListener('pal:reset', onReset); timers.forEach(clearTimeout); timers.clear(); waiters.clear(); watchers.clear(); },
    _sleep: sleep, _settleMs: settleMs,
  };
}

// ---- page readers that fill {braces} in the wording
export const Readers = {
  enrolled: (doc) => ({ enrolled: text(doc.querySelector('[data-testid=enrolled-count]')) }),
  headline: (doc) => ({ headline: text(doc.querySelector('[data-testid=run-headline]')) }),
  outcomes: (doc) => ({ outcomes: text(doc.querySelector('[data-testid=outcome-summary]')) }),
};

// ---- page-state checks: a bubble only shows when the page shows what it claims
function checks(doc) {
  return {
    manualLaptopWaiting: () => { const el = doc.querySelector('[data-testid=status-dev-box-01]'); return !!el && !/^Enrolled/.test(text(el)); },
    ranWithFindings: () => !!doc.querySelector('[data-testid=findings-table]') && !doc.querySelector('[data-testid=empty-findings]'),
    observabilityHasRows: () => !!doc.querySelector('[data-testid=run-observability] [data-testid=ro-lane-agent]') && !doc.querySelector('[data-testid=run-observability] [data-testid=ro-empty]'),
    opsInAudit: () => doc.querySelector('[data-testid=group-ops]')?.getAttribute('data-mode') === 'audit',
  };
}

function targetFor(doc, t) {
  if (!t) return null;
  if (typeof t === 'string') return t;
  if (t.selector) {
    const check = t.check ? checks(doc)[t.check] : null;
    return () => { const e = doc.querySelector(t.selector); return e && (!check || check()) ? e : null; };
  }
  return null;
}

/** The script as engine steps. `captions` is /api/story. */
export function buildSteps({ captions, host, doc = document, script = STEPS }) {
  let tab;   // a step with no tab of its own belongs to the last page named before it, so Back always shows the right page
  return script.map((s) => {
    if (s.tab) tab = s.tab;
    const step = { key: s.key, type: s.type, trigger: s.trigger, modes: s.modes, sampleKey: s.sampleKey, prefer: s.prefer, place: s.place, fixedSecs: s.fixedSecs, frameTimeoutMs: s.frameTimeoutMs, tab };
    if (s.press) step.prompt = { press: s.press.selector, ticks: s.press.ticks };
    if (s.askLine) step.lines = () => [s.askLine];
    if (s.live) step.live = () => Readers[s.live](doc);
    // React renders the page after host.switchTab returns: give it a moment before the target is looked for.
    step.before = async () => { await host._sleep(host._settleMs); };
    if (s.type === 'bubble') step.target = targetFor(doc, s.target);
    return step;
  });
}
