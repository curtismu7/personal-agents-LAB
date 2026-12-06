# personal-agents-LAB

Demo-tier standalone lab (WP2 of the deck gap-closure job): Personal Agent discovery and enforcement, Mock only. Repo curtismu7/personal-agents-LAB; port **7850 is PROVISIONAL** (no board row, shelf entry, proxy route or pin: owner-gated). Spec: `docs/specs/2026-11-30-personal-agents-lab.md`. Fork of privilege-semantic-cache-LAB used as a scaffold. Source of every product claim: the Ping 2026-11-23 release deck (NEVER copy its text into the repo; write our own wording; every claim is UNVERIFIED on our tenant). Everything else is the lab's own model and says so.

- Run `npm start` (127.0.0.1:7850, serves `web/dist`), build `npm run build`, test `npm test` (server, web, scripts), preflight `npm run doctor`, reset `npm run reset`, content pack `npm run content-pack`. Node 26. Heavy work on the Air: `air-test . -- npm test` (git-add new files first; fall back local only on exit 3 and say so).
- Core `server/src/`: `fleet.js` (catalogs: 6 sensors, 4 artifact types, 5 surfaces, modes, actions; pure `surfaceFor` and `decide`), `engine.js` (the session: devices, groups, links, findings, lab clock; every refusal a named LabError), `scenarios.js` (10 scenarios as data, hand-counted expected results), `data/fleet.json` (invented fleet, hosts `.example` only), `app.js` (API), `checks.js` (doctor), `runObs.js` (rule 27 events, stdout lines, rule 14 trace), `bounds.js`.
- Engine files never read the wall clock or a timer (a test enforces it); time is the lab clock. Verdicts: off = Not evaluated; audit = predictions (Would warn / Would block), never a block; enforce acts. Enforce needs `optIn: true` AND an audit run (lab rule) AND, for the cluster group, a named namespace. "Not enforceable" always names its reason.
- Web (`web/`, React + Vite): pages Enroll, Discover, Enforce, Scenarios, Diagram, Stories, Limits. Shared pieces (top-menu, floating-dialog, diagram-kit, mode-modal, run-observability, talk-track, story, JsonPane, standalone-ui.css) are vendored from `shared/` main, pinned, never hand-edited. The TopMenu `mode` prop gives Mock | Real; Real is locked (`realAvailable: false`).
- Branding: `server/src/brand/` is the copied, pinned shared PingAir Airlines package; never hand-edit it. `cast.js` supplies `AIRLINE.name` and `AIRLINE.host` only to the `airlines` pack. Customer `cast` overrides still win; dated specs retain their historical wording.
- Story mode: `story/captions.md` is the one wording file (opening slide carries a `## Header`, rule 29), `web/src/storyScript.js` the script, `storyWiring.js` the host. The page announces ONE run per viewer action (`pal:run-start` / `pal:run-end`): the push to every device, Run discovery, switching a group to Enforce. Setup writes inside an action are not runs.
- The diagram `server/diagrams/personal-agents.json` is diagram-studio/1 data authored here and pinned; it is NOT in diagram-studio main yet (upstream PR owner-gated).
- Docker: `docker-compose.yml` publishes `127.0.0.1:7850` only, non-root, read-only, `restart: unless-stopped`; pinned by `scripts/compose.test.mjs`.
- Real mode: there is no Endpoint Controller here; Real answers 409 and the modal says it needs the owner's. Never fake it. The standalone genuine macOS package under `install-package/` is separate: build/install instructions and its important interrupted-one-time-link limitation are in `docs/real-install-package.md`; narrow test is `npm run test:install-package`, loopback fake only. Do not install/load it or call a service as an agent.
- No AI attribution in commits or files. GitHub account `curtismu7`. No push, no repo creation, no shelf/proxy/pin/release without the owner's go.

## Never-repeat lessons
- A worktree basename must be unique (air-test names its remote folder after it).
- `new URL('./x', import.meta.url)` in a server file the web tests import must go through a variable (Vite rewrites the literal).
- Dockerfile `COPY` sources must not be excluded by `.dockerignore`; `story/captions.md` is copied into the image.
- The first stories load sends no `vertical` (a default parameter would hide customer.config).
- Reset, a mode switch and a vertical change clear the scenario from the address hash; a page runs a hash scenario only on a deliberate navigation.
- A late answer from a run started before a Reset, vertical change or mode switch is dropped.
- A user-typed name is never a template: only seeded names are filled with cast words.
- A `fetch` cannot override the Host header: test the 421 path with `http.request`.
- The tool layer turns the characters U+2028 and U+2029 into raw newlines inside a regex literal: use `\p{Zl}\p{Zp}`.
- zsh: never name a loop variable `path`; `rm -rf` with a glob is refused by the harness, list directories explicitly.
- A port is checked against running containers and compose files (`docker ps`), not only the registry.
