// What is simulated, and what is and is not sourced. Returned by /api/info and drawn on the Limits page (rule 2: the mode modal carries the short version).
export const SOURCE_NAME = 'the Ping 2026-11-23 release deck (not copied here)';

export const BANNER = 'SIMULATED. An invented fleet of endpoints, invented AI apps, six discovery sensors, an enforcement engine and onboarding links, all computed in this app on a lab clock: no Endpoint Controller, no Browser Plugin, no Node Sensor, no MDM and no network call. '
  + 'Every product statement here comes from one source, the Ping 2026-11-23 release deck, and is UNVERIFIED on our tenant. '
  + 'Everything else (the fleet, the apps, how a verdict is composed, the enforce gates, the link lifetime, the starter policy) is this lab\'s own model, labelled UNVERIFIED.';

// Listed on purpose so nobody reads them as product behaviour.
export const UNVERIFIED = Object.freeze([
  'The fleet, the AI apps (Lumen Chat, Pico Runtime, TaskPilot, QuillSheet, ChatHub, notes-mcp, model-trainer), every host, pod and file path are invented.',
  'How a verdict is composed: the lab combines the group\'s mode, the rule for the app and the surface that can act. The product\'s own decision order is not confirmed.',
  'Enforce gates: the lab refuses enforce without an explicit opt-in and until a run has evaluated the group in audit. The deck says enforcement is opt-in and begins in audit; the second gate is the lab\'s own.',
  'Off: the lab keeps discovery running and switches only the policy evaluation off. What the product does in off is not confirmed.',
  'What cannot be enforced: a warning and a block both need a surface that can reach the finding. Linux workstations, macOS findings that are not network traffic, a browser without the plugin and a namespace that is not named are shown as "Not enforceable" because the deck lists only the surfaces below. The product may differ.',
  'Onboarding links: a link lives 15 lab minutes and works once, and a Linux workstation gets its link by hand. The deck says Jamf or Intune supplies a one-time link and the agent registers at startup; the lifetime and the manual path are the lab\'s own.',
  'Artifact findings (a hook that runs a shell command, an instruction file that skips confirmations) are invented examples. The deck says artifact scanning covers skills, plugins, instruction files and hooks; it does not say what is flagged or that anything is enforced.',
  'The starter policy (warn, monitor and deny per app) is the lab\'s own.',
]);

export const RELEASE_DECK_DATE = '2026-11-23';

// The Limits page: what the deck says (UNVERIFIED on our tenant, in our own words) and this lab's own model. The one place these are written.
export const SOURCED = Object.freeze([
  'Six discovery sensors for Personal Agents: network behaviour fingerprinting, a local LLM runtime sensor, endpoint inventory, MCP server discovery, browser activity, and Kubernetes workloads through a per-node sensor.',
  'Discovery covers macOS, Windows and Linux, and the Chrome, Edge, Firefox and Safari browsers. The Endpoint Controller runs on workstations with a Browser Plugin; a Node Sensor daemon runs on Kubernetes and Docker hosts.',
  'Artifact scanning covers skills, plugins, instruction files and hooks.',
  'Enforcement per surface: Windows (process-creation blocking and network filtering), macOS (policy through a system network extension), browsers (block requests to denied AI destinations, including AI embedded in a workspace) and Kubernetes (terminate unauthorized process execution in explicitly named namespaces).',
  'Enforcement is opt-in, begins in audit mode and is rolled out in scope. Modes are off, audit and enforce; actions are warn, allow, monitor and deny.',
  'Zero-touch onboarding: Jamf or Intune supplies a one-time onboarding link and the agent registers at startup.',
]);

export const LAB_MODEL = Object.freeze([
  'The fleet is twelve invented devices in four rollout groups (three endpoint groups and one cluster group), managed through Jamf, Intune or a node-sensor daemon set; one Linux workstation has no MDM and gets its link by hand. Names and hosts are made up and every host ends in .example.',
  'A device reports signals to the sensors that run on it: workstations run five sensors, a cluster node runs the node sensor. A run (Discover) collects what the sensors of every enrolled device report, once: running it again finds nothing new.',
  'A verdict is one of: Not evaluated (group off), Allowed, Recorded (monitor), Would warn / Warned, Would block / Blocked, or Not enforceable with the reason. A warning, like a block, is delivered through a surface; where none can reach the finding it is Not enforceable. In audit the outcome is what would happen and nothing is blocked; in enforce it happens.',
  'A finding is blocked only through a surface that can act on it: Windows process creation for an app that runs on the machine, Windows network filtering for traffic, the macOS network extension for traffic, the browser plugin for a browser finding, and a named namespace for a cluster finding.',
  'Time is the lab clock. The Advance control moves it; nothing waits or sleeps. A link expires 15 lab minutes after it is issued.',
]);
