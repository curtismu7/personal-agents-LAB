# personal-agents-LAB

**Tier: Demo.** A standalone lab on Personal Agents: how a security team finds the AI tools people run on their own endpoints, and switches policy on without breaking anyone's work. Six discovery sensors, artifact scanning, enforcement per surface (Windows, macOS, browsers, Kubernetes), modes off / audit / enforce, actions warn / allow / monitor / deny, a scoped opt-in rollout that starts in audit, and zero-touch onboarding through Jamf or Intune. An invented fleet at PingAir Airlines.

**Status: built locally, not shipped.** The repo, the shelf registry entry, the proxy route, the submodule pin and the release are the owner's integration steps and are not done here. **Port 7850 is PROVISIONAL** (checked free against running containers and compose files; not registered on the board).

**Where this came from.** A fork of privilege-semantic-cache-LAB used as a scaffold: its shell, server layout, workspaces, customer config, four vertical packs, doctor, reset, health, talk-track, content-pack and Docker pattern were copied and its identity stripped (names, port, catalog, cache and encoder engine, scenarios, stories, diagram and the tests that pinned them). Every shared piece was re-vendored from AI-DEMO-Standalone `shared/` main and pinned. Story mode was added from the shared `story` code.

## Simulated, and not
- **Simulated:** the fleet (twelve devices), the sensors, the AI apps (all invented: Lumen Chat, Pico Runtime, TaskPilot, QuillSheet, ChatHub, notes-mcp, model-trainer), the artifacts, the onboarding links, the policy engine and time (a lab clock). No Endpoint Controller, Browser Plugin, Node Sensor or device manager exists here, and nothing leaves this machine. The Mock or Real modal that opens the page says so (once per browser session).
- **Ping claims, UNVERIFIED on our tenant** (one source: the 2026-11-23 release deck, not copied; the wording is ours): the six sensors, artifact scanning, the four enforcement surfaces, the modes and actions, "opt-in and begins in audit mode", and zero-touch onboarding with a one-time link.
- **UNVERIFIED (this lab's own model):** the fleet and apps, how a verdict is composed, the audit-first enforce gate, what Off does, the 15-minute link, the manual link for a Linux workstation, "Not enforceable" cases, the starter policy. The Limits page lists each.

## Mock and Real
Mock only. The header toggle shows Real with a lock and "owner only". `GET /api/info` reports `source: mock`, `realAvailable: false` with the plain reason; `POST /api/mode {"source":"real"}` answers 409. **Real needs the owner's Endpoint Controller**, which this lab does not have, so it stays simulated.

## Genuine macOS install package (separate from the Mock lab)
`install-package/` builds a genuine versioned macOS enrollment package: a thin LaunchDaemon/shell entrypoint, bounded Node HTTPS client, durable attempt receipt and loopback fake-server tests. It does not modify or enable the existing Mock UI/scenarios. For build, MDM mapping, configured-endpoint-only networking and recovery limits see **[docs/real-install-package.md](docs/real-install-package.md)**. No daemon has been installed or loaded. Real Jamf/Intune delivery, managed-device execution and Endpoint Controller compatibility remain UNVERIFIED until owner-run.

## Run
```sh
npm ci
npm run build      # builds web/dist, which the server serves
npm start          # http://127.0.0.1:7850/  (loopback only; the API is under /api)
npm test           # server (lab + src/brand/*.test.mjs), web (vitest), scripts (node --test scripts/*.test.mjs), installer
npm run doctor     # one check per scenario, the fleet, refusals, stories, diagram, netguard, an HTTP pass through the API
npm run reset      # resets a running lab: the default workspace, or node scripts/reset.mjs [base-url] [workspace]
./scripts/run.sh   # install if needed, build if needed, doctor, start
```
Docker (OrbStack): `HOST_PORT=7850 docker compose up --build -d`, published on `127.0.0.1` only, non-root, read-only, `restart: unless-stopped`, healthcheck on `/api/health`. For branding, copy `customer.config.example.json` to `customer.config.json` beside the compose file and uncomment the volume in `docker-compose.yml`.
Node 26. Heavy work on the Air: `air-test . -- npm test` (git add new files first). The tests need no web build.

## Pages
- **Enroll**: an empty state until something is enrolled; "Push to every managed device" (Jamf, Intune and the node-sensor daemon set, each button on its own too); per device "Issue link" (a mock one-time link, shown raw and labelled) and "Agent starts and registers"; the lab clock with "Advance by 16 minutes" so a link can expire; add a device or a rollout group (names are bounded and shown as text).
- **Discover**: "Run discovery and evaluate" (all groups or one), the six sensor cards with counts, the findings table (endpoint, sensor, app, group and mode, rule, surface, outcome chip with the reason), the artifact table (skills, plugins, instruction files, hooks; flagged ones say why), the run trace (a W3C traceparent per hop) and what the run left behind.
- **Enforce**: per group, Off / Audit / Enforce with an opt-in tick, an action per AI app, and for the cluster group the namespaces named for enforcement. A refusal appears in words with its named code.
- **Scenarios**: ten scenarios with hand-written expected results, each on its own copy of the fleet.
- **Diagram**: `personal-agents`, loaded by name from diagram-studio-format data: movable boxes, Simulate, Prev/Next, speed, Reset (also restores box positions).
- **Stories**: ten stories as data with `{{cast}}` tokens and four vertical packs (airlines, the default, with PingAir Airlines; retail, health, finance). The talk track is `docs/talk-track.md`, one source for the page, the header dialog and presenter mode (`P`).
- **Limits (UNVERIFIED)**: what the deck says, what is the lab's model, what the lab does not know.
- **Story mode**: the Demo | Story toggle in the header walks the live page with bubbles and slides; wording in `story/captions.md`, served at `GET /api/story`.

## API
`GET /api/health`, `/api/info`, `/api/fleet`, `/api/findings`, `/api/scenarios`, `/api/stories`, `/api/story`, `/api/diagram?name=`, `/api/run-observability`; `POST /api/mode`, `/api/reset`, `/api/run`, `/api/scenario/:id`, `/api/enroll/link`, `/api/enroll/register`, `/api/enroll/channel`, `/api/clock/advance`, `/api/devices`, `/api/scopes`; `PUT /api/endpoints/:id/scope`, `/api/scopes/:id/mode`, `/api/scopes/:id/rules`, `/api/scopes/:id/namespaces`. Every write is same-origin JSON and bounded; every refusal is `{ error, message }` with a named code.

## Port
**7850 is PROVISIONAL**: set `PORT` (7800-7999) to move it. The shelf entry (`docs/shelf-entry.json`) carries the placeholder catalog id D000.

## Workspaces and branding
Each browser tab sends `X-Workspace` (default `default`); the fleet, the groups, the links, the findings, the lab clock and the last run are per workspace (at most 20; the least recently used is forgotten), and Reset clears one. `customer.config.json` (git-ignored; see `customer.config.example.json`) sets the lab's name, tagline, vertical and the eight cast words. An explicit `cast.brand` still wins. To return to the shared PingAir Airlines default after an older override, remove `cast.brand` and `cast.host` (or replace the config with the current example), then restart the lab.

## Scenarios
`GET /api/scenarios`; run one with `POST /api/scenario/:id`: six-sensors-report, artifacts-scanned, starts-in-audit, enforce-is-opt-in-after-audit, blocks-on-each-surface, unnamed-namespace-is-not-terminated, zero-touch-onboarding, off-evaluates-nothing, scoped-rollout, nothing-enrolled-is-empty. The expected numbers were counted by hand from `server/src/data/fleet.json`.

## Observability (rule 27)
Every run leaves two things. **On the lab's standard output (`docker logs`)** one line per decision: `<iso time> personal-agents-lab decision step=<step> actor=<endpoint id> result=passed|stopped|unclear run=<id>`, ids only. **In the page**, the shared "what this run left behind" panel lists the same decisions in time order across the six layers; every row is tagged **simulated** and a layer with nothing says **not logged** (Person, Authorize, Agent gateway and Resource server have nothing here). Agent is the lab's mock Endpoint Controller and Node Sensor, Privilege is its mock policy service. The lab reads no log, so it claims nothing about what any product logged; where a real Endpoint Controller or the policy service logs a sensor report or a block, and where such logs could stream (a log collector to a SIEM), is UNVERIFIED. Time is when the lab computed it.

## Layout
`server/src/` (`fleet.js` catalogs and the pure decision, `engine.js` the session, `scenarios.js`, `app.js`, `checks.js` doctor, `runObs.js` for the panel and the trace, `workspaces.js`, stories and customer config, `data/fleet.json` the invented fleet), `web/` (React + Vite), `story/captions.md`, `docs/`. Vendored byte for byte and pinned by tests: `server/src/brand/` (the shared PingAir Airlines package), `server/src/{health,doctor,runObservability}.js`, `server/src/story/`, `web/src/{top-menu,floating-dialog,diagram-kit,mode-modal,run-observability,talk-track,story}/`, `web/src/components/JsonPane.*` and `web/src/standalone-ui.css`. Never hand-edit; change the shared component first, then re-vendor and re-pin. `server/diagrams/personal-agents.json` is diagram-studio/1 data authored here (not yet in diagram-studio main: an upstream PR there is owner-gated), pinned by `server/diagrams/diagrams.sha256`.
