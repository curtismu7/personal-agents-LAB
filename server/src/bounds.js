// Every hostile-input bound in one place. The spec lists them; tests pin them.
export const BOUNDS = Object.freeze({
  maxNameChars: 60,               // a device or rollout-group name
  maxDevices: 40,                 // the managed list, seeded devices included
  maxScopes: 8,                   // rollout groups, seeded ones included
  maxNamespaces: 20,              // per cluster group
  maxLinks: 200,                  // one-time links kept
  linkTtlMs: 15 * 60_000,         // lab time a one-time link stays valid
  maxAdvanceMs: 24 * 3_600_000,   // one day of lab time per call
  maxRunsKept: 20,
  maxEvents: 400,                 // events one run leaves behind
  maxBodyBytes: 128 * 1024,
});
