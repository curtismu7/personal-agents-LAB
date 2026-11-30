<!--
  All the WORDING for the Personal Agents lab's Story walk-through. The lab serves this file at GET /api/story (the shared Story parser).

  Rules for editing safely:
  - The first page has a "## Header" naming what the demo shows (rule 29): keep it on the Opening Slide.
  - Don't rename a "# Opening Slide" / "# Closing Slide" / "# Slide: <key>" / "# Step: <key>" heading, and don't rename
    a "## Header" / "## Title" / "## Text" / "## Lead" / "## Verdict" / "## Column A: ..." / "## Column B: ..." heading.
  - A "## Column A: <label>" or "## Column B: <label>" heading's <label> IS shown on the slide as that
    column's own heading: edit it freely, just keep "Column A:" / "Column B:" at the start of the line.
  - Keep each bullet under a column on its own line starting with "- ".
  - "---" on its own line separates one section from the next. Keep those.
  - Live values go in {braces}, for example {enrolled}. The page fills them in.
  - Public-safe: no internal hostnames, tenant or client ids, keys, customer names. Say only what the run proved.
  - Every product statement is a Ping claim from the 2026-11-23 release deck and UNVERIFIED on our tenant; the lab's own model says so.
-->

# Opening Slide

## Header
Personal Agents: find the AI on your endpoints, then enforce safely

## Title
Discovery first, audit by default, enforcement by group

## Lead
An invented fleet shows how a security team finds the AI tools people run on their own machines, and switches policy on without breaking anyone's work. Everything is simulated and every product statement is a Ping claim, UNVERIFIED on our tenant.

## Column A: Three steps
- Enroll: the device manager pushes the agent
- Discover: six sensors report
- Enforce: one group at a time, after an audit

## Column B: What this is not
- Not a real Endpoint Controller
- Not measured on a tenant
- Nothing leaves this machine

## Verdict
Real mode needs the owner's Endpoint Controller, so this lab stays simulated.

---

# Step: enroll_intro

## Title
Nothing is enrolled yet

## Text
Zero-touch onboarding means nobody visits a device. The device manager pushes the agent and a one-time link, and the agent registers when it starts. Until something is enrolled, no sensor reports anything.

---

# Step: enroll_prompt

## Title
Push the agent to every managed device

## Text
Jamf reaches the Macs, Intune the Windows PCs and the daemon set the cluster nodes. Press "Push to every managed device" and the lab issues a one-time link for each and registers each agent.

---

# Step: enroll_done

## Title
The fleet is enrolled

## Text
{enrolled} are enrolled. Each joined its rollout group in audit mode. The Linux laptop is not among them: it has no device manager, so its link comes from an administrator.

---

# Step: enroll_link

## Title
A device outside any manager

## Text
A bulk push is refused for a device with no zero-touch path. Its link is issued one device at a time and the agent registers with it. A link works once and expires on the lab clock; the lifetime is the lab's own choice.

---

# Step: discover_prompt

## Title
Run discovery

## Text
One run collects what the sensors of every enrolled device report and evaluates policy against each finding. Press "Run discovery and evaluate". Running again finds nothing new.

---

# Step: discover_done

## Title
What the run found

## Text
{headline}

---

# Step: discover_sensors

## Title
Six sensors

## Text
Network behaviour fingerprinting, the local runtime sensor, endpoint inventory, MCP server discovery and browser activity run on workstations; the node sensor runs on the cluster. Each card counts what its sensor reported. The findings are invented.

---

# Step: discover_audit

## Title
Audit: predictions, not blocks

## Text
{outcomes}. Every group is in audit, so "Would block" and "Would warn" are predictions and nothing is blocked. "Not enforceable" names a finding no surface can reach, with the reason.

---

# Step: discover_artifacts

## Title
Skills, plugins, instruction files and hooks

## Text
Artifact scanning lists the extra files AI tools bring, and flags the risky ones with a plain reason. They are found and flagged only; this lab claims no enforcement on artifacts. The flags are invented examples.

---

# Step: observability_panel

## Title
What the run left behind

## Text
Every decision above is listed in time order, tagged simulated: the lab's own mock computed it. A layer with nothing says so, and the lab claims nothing about what a product logged. The same decisions go to the lab's standard output, one line each.

---

# Step: enforce_intro

## Title
Enforcement is opt-in

## Text
Ping claim, UNVERIFIED on our tenant: enforcement is opt-in and begins in audit mode, with modes off, audit and enforce and actions allow, warn, monitor and deny. This page is where a group opts in.

---

# Step: enforce_groups

## Title
Every group starts in audit

## Text
Each rollout group has its own mode and its own action per AI app. Audit evaluates and records, and blocks nothing. Off switches the evaluation off. Switching on is deliberate and one group at a time.

---

# Step: enforce_prompt

## Title
Opt the first group in

## Text
Tick "This group opts in to enforcement" and press Enforce for this group. Without the tick, or before an audit run, the switch is refused with a named reason.

---

# Step: enforce_done

## Title
This group now blocks

## Text
The deny rules that said "would block" now say "Blocked", through the surface that can reach each finding. Other groups with the same rules are still only predictions.

---

# Step: enforce_surfaces

## Title
Where enforcement acts

## Text
Windows blocks at process creation and at the network, macOS acts on network traffic, browsers block requests with the plugin, and the cluster terminates a process only in a named namespace. These are the deck's surfaces, UNVERIFIED on our tenant.

---

# Step: enforce_cluster

## Title
The cluster names its namespaces

## Text
A cluster group cannot enforce until a namespace is named. A process in an unnamed namespace is reported and left running.

---

# Closing Slide

## Header
Personal Agents: find the AI on your endpoints, then enforce safely

## Title
Find first, predict, then switch on by group

## Lead
Six sensors, flagged artifacts, and policy that starts in audit. Enforcement was a deliberate choice for one group, acting through the surface that could reach each finding.

## Column A: What this lab showed
- Zero-touch onboarding with one-time links
- Findings from six sensors and flagged artifacts
- Audit predictions, then a scoped enforce

## Column B: What it did not claim
- No real Endpoint Controller or Browser Plugin
- Nothing measured on a tenant
- The fleet, the apps and the verdict logic are the lab's own model

## Verdict
Every product statement here is a Ping claim, UNVERIFIED on our tenant.
