# personal-agents-LAB spec

**Status:** built and locally verified (the owner's WP2 brief, 2026-11-30; review pass pending)   **Owner:** curtismu7 (decides)   **Tier:** Demo (process Tier 1: a lab only the owner sees until shipped)
**Parent spec:** `docs/specs/2026-11-30-deck-gap-closure.md` in AI-DEMO-Standalone (branch docs/deck-gap-closure), work package 2.

## Goal
Show how a security team finds the AI tools people run on their own machines (Personal Agents), and how it then switches policy on safely: discovery first, audit mode by default, a scoped opt-in to enforcement. Mock mode only. For a room: an invented fleet at AirGuard Airlines, the six discovery sensors, artifact scanning, enforcement per surface, zero-touch onboarding.

## Sources and honesty
Every product statement comes from one source, the Ping 2026-11-23 release deck (never copied here, wording is ours), and every one is **UNVERIFIED on our tenant**. What the deck does not say (the invented fleet and apps, how a verdict is composed, the enforce gates, the link lifetime, the starter policy) is this lab's own model and is labelled **UNVERIFIED (lab model)** on the Limits page. There is no Endpoint Controller in this repo: Real mode answers 409 and the mode modal says Real needs the owner's Endpoint Controller. Nothing is faked.

## What is simulated
Everything: fleet, sensors, apps, artifacts, onboarding links, policy engine, time (a lab clock). No network call.

## Acceptance criteria (each has a test, a doctor check or a browser check)
1. **Six sensors.** After enrolling the fleet and one run, every sensor (network fingerprint, local LLM runtime, endpoint inventory, MCP server discovery, browser activity, Kubernetes workloads via a node sensor) has at least one finding, each attributed to an endpoint.
2. **Artifact scanning.** The run lists artifacts of all four types (skill, plugin, instruction file, hook); some are flagged with a plain reason. Artifacts are discovery only: no enforcement is claimed for them.
3. **Four enforcement surfaces.** With a scope in enforce and a deny rule: a Windows endpoint is blocked at process creation and at the network; a macOS endpoint at the network extension; a browser request is blocked where the browser plugin is present; a Kubernetes process is terminated only in a namespace explicitly named for enforcement.
4. **Modes and actions.** Modes off / audit / enforce; actions warn / allow / monitor / deny. Off evaluates nothing (outcome "Not evaluated"); audit never blocks (deny shows "Would block", warn shows "Would warn"); enforce blocks on deny and warns on warn.
5. **Starts in audit, opt-in, scoped.** Every rollout group starts in audit. Enforce is refused with `enforce_needs_opt_in` unless the request opts in, and with `enforce_needs_audit_first` until a run has evaluated that group while it was in audit. Switching one group to enforce leaves the others in audit.
6. **Zero-touch onboarding.** A one-time link is issued per device through Jamf (macOS), Intune (Windows) or the node-sensor daemon set (Kubernetes); the agent registers at startup with the link and the endpoint becomes enrolled, in its group's mode (audit). A link works once (`link_used` on the second use), expires on the lab clock (`link_expired`), and an unknown one is `link_unknown`. A Linux workstation has no zero-touch path (`no_zero_touch_path`).
7. **Diagram by name.** The diagram is diagram-studio/1 data loaded by name (rule 17), drawn with the shared diagram kit: movable boxes, Simulate, Reset, speed.
8. **Page contract.** Mock/Real in the header (Real shows "owner only"; `POST /api/mode {source:"real"}` is 409), the mode modal, presenter mode, talk track, Reset, Story mode, Rule 27 panel ("what this run left behind", all rows `simulated`), `GET /api/health` is `demo-health/1`, `npm run doctor` passes.

## Unhappy paths (each has a check)
- **Empty:** nothing enrolled, so a run answers `empty: true` with the reason; the page shows an empty state with the next step. No findings listed.
- **Repeat:** Reset twice; a run twice (no duplicate findings); the same mode or rule set twice (`changed: false`); issuing a link twice for a device returns the same link; bulk enroll twice enrolls nothing new.
- **Refusals with a named code:** `enforce_needs_opt_in`, `enforce_needs_audit_first`, `scope_empty`, `no_named_namespace` (cluster group with none named), `link_used`, `link_expired`, `link_unknown`, `no_zero_touch_path`, `already_enrolled`, `unknown_endpoint`, `unknown_scope`, `bad_mode`, `bad_action`, `bad_namespace`.
- **Not enforceable, said plainly:** Linux endpoints, macOS findings that are not network traffic, a browser finding with no browser plugin, a Kubernetes finding in an unnamed namespace: the outcome is "Not enforceable" with the reason, in audit and in enforce, never a silent allow.
- **Hostile input:** device and group names up to 60 characters; HTML-looking and very long names render as text; control and bidi characters refused; body over 128 KB is 413; non-JSON 415; unknown fields and prototype keys refused; caps on devices (40), groups (8), namespaces (20).
- **A late answer from a run started before a Reset, a mode switch or a vertical change is dropped** (family lesson).
- **Real mode:** 409 with the plain reason; the lab stays simulated. Mock never calls out (netguard with a self-test; a test asserts zero attempts).

## Out of scope
A real Endpoint Controller, Browser Plugin or Node Sensor; Real mode; Coding Agents, AI Platform Agents and the agent graph (other labs); SIEM export; the shelf registry entry, proxy route, submodule pin, repo creation and release (owner-gated); the port 7850 is PROVISIONAL.

## Protected / must not break
Loopback bind, Host check (421), same-origin JSON writes, no outbound call, only `.example` and `.invalid` hosts, no identifiers from other projects, vendored shared pieces never hand-edited (pins verify), no AI attribution, GitHub account `curtismu7`.

## Verification plan
`air-test . -- npm test` (real counts), `npm run doctor`, `conformance.mjs --new --tier=Demo` (0 FAIL, WARNs listed), `check-ui-patterns` (no FAIL), Playwright at 1600 and 375, dark and light, long names, empty state; `walk.py` and `play.py` for Story; history scan 0 and gitleaks; one independent skeptical review pass, then one fix pass.
