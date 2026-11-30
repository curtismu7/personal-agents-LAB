// The Story script: one entry per caption key, in walk order. Pure data, no DOM: the page wiring (storyWiring.js) turns each entry into an engine step
// (a selector, a press prompt, a live line). The wording is in story/captions.md; server/test/story.test.js checks the two agree.
//
//   target   a CSS selector | { selector, check } an element only while the named page-state check holds | { any: [selectors] } the first that exists
//            A bubble whose target is not there is skipped, so no bubble claims something the page does not show.
//   press    { selector, ticks } the page's own button the viewer (or Play) presses, after ticking each checkbox in `ticks`; nothing runs until it is pressed
//   tab      the page the step belongs to (host.switchTab sets the address, so Back and Next keep working after the viewer changes page)
//   live     the name of a page reader in storyWiring.js that fills {braces} in the wording
//
// The page announces one run per viewer action: the push to every device, Run discovery, and switching a group to Enforce (pal:run-start / pal:run-end).

export const TABS = { enroll: 'enroll', discover: 'discover', enforce: 'enforce' };

export const STEPS = [
  { key: 'opening', type: 'slide', trigger: 'load', tab: 'enroll' },

  // ---- Enroll: zero-touch onboarding
  { key: 'enroll_intro', type: 'bubble', tab: 'enroll', trigger: 'load', target: '[data-testid=empty-fleet]', prefer: 'below' },
  { key: 'enroll_prompt', type: 'bubble', tab: 'enroll', trigger: 'load', target: '[data-testid=push-all]', prefer: 'below', press: { selector: '[data-testid=push-all]' }, askLine: 'asks: press Push to every managed device' },
  { key: 'enroll_done', type: 'bubble', tab: 'enroll', trigger: 'run-done', target: { selector: '[data-testid=enrolled-count]', check: 'manualLaptopWaiting' }, live: 'enrolled', prefer: 'below' },
  { key: 'enroll_link', type: 'bubble', tab: 'enroll', trigger: 'load', target: { selector: '[data-testid=device-dev-box-01]', check: 'manualLaptopWaiting' }, prefer: 'above' },

  // ---- Discover: six sensors, flagged artifacts, audit
  { key: 'discover_prompt', type: 'bubble', tab: 'discover', trigger: 'load', target: '[data-testid=run]', prefer: 'below', press: { selector: '[data-testid=run]' }, askLine: 'asks: press Run discovery and evaluate' },
  { key: 'discover_done', type: 'bubble', tab: 'discover', trigger: 'run-done', target: { selector: '[data-testid=run-headline]', check: 'ranWithFindings' }, live: 'headline', prefer: 'below' },
  { key: 'discover_sensors', type: 'bubble', tab: 'discover', trigger: 'load', target: { selector: '[data-testid=sensor-grid]', check: 'ranWithFindings' }, prefer: 'above' },
  { key: 'discover_audit', type: 'bubble', tab: 'discover', trigger: 'load', target: { selector: '[data-testid=outcome-summary]', check: 'ranWithFindings' }, live: 'outcomes', prefer: 'below' },
  { key: 'discover_artifacts', type: 'bubble', tab: 'discover', trigger: 'load', target: '[data-testid=artifacts-card]', prefer: 'above' },
  { key: 'observability_panel', type: 'bubble', tab: 'discover', trigger: 'load', target: { selector: '[data-testid=run-observability] [data-testid=ro-lane-agent]', check: 'observabilityHasRows' }, prefer: 'below' },

  // ---- Enforce: opt-in, per group
  { key: 'enforce_intro', type: 'bubble', tab: 'enforce', trigger: 'load', target: '[data-testid=enforce-intro]', prefer: 'below' },
  { key: 'enforce_groups', type: 'bubble', tab: 'enforce', trigger: 'load', target: { selector: '[data-testid=group-ops]', check: 'opsInAudit' }, prefer: 'right' },
  { key: 'enforce_prompt', type: 'bubble', tab: 'enforce', trigger: 'load', target: { selector: '[data-testid=optin-ops]', check: 'opsInAudit' }, prefer: 'below', press: { selector: '[data-testid=mode-ops-enforce]', ticks: ['[data-testid=optin-ops]'] }, askLine: 'asks: tick the opt-in, then press Enforce' },
  { key: 'enforce_done', type: 'bubble', tab: 'enforce', trigger: 'run-done', target: { selector: '[data-testid=group-ops][data-mode=enforce] [data-testid=group-outcomes-ops]' }, prefer: 'below' },
  { key: 'enforce_surfaces', type: 'bubble', tab: 'enforce', trigger: 'load', target: '[data-testid=surfaces]', prefer: 'above' },
  { key: 'enforce_cluster', type: 'bubble', tab: 'enforce', trigger: 'load', target: '[data-testid=namespaces-cluster]', prefer: 'above' },

  { key: 'closing', type: 'slide', trigger: 'load', tab: 'enroll' },
];

// Mock wording this lab does not use (one wording; no sample_* variants).
export const EXTRA_SAMPLE_KEYS = [];
export const STORY_ONLY = ['observability_panel'];
export const VIDEO_ONLY = [];

// What the parity test hands to captions.js parity(): the caption keys this script needs.
export function scriptKeys() {
  return {
    steps: STEPS.filter((s) => s.type === 'bubble').map((s) => s.key),
    slides: STEPS.filter((s) => s.type === 'slide').map((s) => s.key),
    sampleKeys: [...STEPS.map((s) => s.sampleKey).filter(Boolean), ...EXTRA_SAMPLE_KEYS],
  };
}
