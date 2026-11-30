# Talk track

<!-- The source for the Talk track view and the presenter mode. Written once with {{castBrand}}-style tokens; the four vertical packs
     (airlines, retail, health, finance) and customer.config.json fill them. A test fails on a token no pack defines. A heading that starts with
     "S01:" to "S10:" belongs to the story of the same number. Keep every section short enough to say in a minute. -->

## Before you start

You are about to show how a security team finds the AI tools people run on their own machines, and how it switches policy on without breaking anyone's work: discovery first, audit mode by default, then a scoped opt-in to enforcement. Say first where the claims come from. Every product statement on these pages comes from one source, the Ping 2026-11-23 release deck, and is UNVERIFIED on our tenant. The fleet, the apps and the way a verdict is composed are this lab's own model and are labelled so. The Mock or Real modal opens first and says the same; close it with Got it.

The story is told for {{castBrand}}, an invented example. The verticals change the words, not the engine and not the numbers. The three pages are the three steps: Enroll (get the agent onto the devices), Discover (see what the sensors found) and Enforce (choose, per group, what happens).

## What is simulated, and what is not

Everything is simulated: the devices, the six sensors, the AI apps, the onboarding links, the enforcement and time. Nothing leaves this machine, and a guard refuses any outbound call. There is no Endpoint Controller in this lab. Real mode needs the owner's Endpoint Controller, so its button says "owner only" and the lab stays simulated; do not pretend otherwise.

Say plainly what the lab invented: the twelve devices, the seven AI apps (Lumen Chat, Pico Runtime, TaskPilot, QuillSheet, ChatHub, notes-mcp, model-trainer), every host and path, the starter policy, the fifteen-minute link and the rule that enforce needs an audit run first. The deck names the sensors, the surfaces, the modes and the actions; the Limits page lists the rest.

## S01: All six sensors report

On the Enroll page push the agent to Jamf, Intune and the cluster, hand the Linux laptop its link by hand, then press Run on the Discover page. Point at the six sensor cards: each has a count, and each finding below names its endpoint. {{castOwner}} did not have to know where to look. Remind the room these are invented findings.

## S02: Skills, plugins, instruction files and hooks are scanned

Stay on Discover and scroll to the artifacts table. Four kinds: skills, plugins, instruction files and hooks. Open one flagged row and read the reason aloud, for example a hook that runs a shell command on every prompt. Say that the deck lists artifact scanning under discovery; this lab does not claim any enforcement on artifacts.

## S03: Everything starts in audit mode

Go to Enforce. Every group reads Audit. Point at the outcomes column on Discover: "Would warn" and "Would block" are predictions, and "Blocked" is zero. Say it slowly: nothing was blocked, and {{castApp}} still works. This is the point of starting in audit.

## S04: Enforcement is opt-in, and only after an audit run

On Enforce try to switch {{castTeamA}} to Enforce without ticking "This group opts in": the page shows the refusal in words. Tick it and try before running discovery: refused again, the group has not been evaluated in audit. Run, then switch. The rule that said "would block" now says "Blocked". Press the same switch again: nothing changes.

## S05: Each enforcement surface blocks what it can, and says what it cannot

Use the Scenarios page: run "Each enforcement surface blocks what it can". Walk the Surface column: Windows process creation, Windows network, macOS network extension, browser, Kubernetes namespace. Then read the "Not enforceable" rows with their reasons: a Linux laptop, a macOS finding that is not network traffic, a browser with no plugin, an unnamed namespace. A tool that stays silent about what it cannot block is the dangerous one.

## S06: The cluster enforces only in namespaces that are named

On Enforce, the cluster group will not switch until a namespace is named. Name ml-sandbox, switch, and the training process there is terminated; the same job in the booking namespace is only reported. Say why: terminating the wrong process in a production namespace is the worst outcome.

## S07: Zero-touch onboarding with a one-time link

On Enroll press "Issue link" for a Mac: the link is a mock value, shown on purpose. Press it again: the same link. Press "Agent starts and registers": the laptop is enrolled in audit mode. Press it again: the link was already used. Advance the clock by sixteen minutes on a second laptop's link and it expires. The Linux laptop has no zero-touch path, so its link comes from an administrator.

## S08: Off evaluates no policy

Set one group to Off. Its findings stay on the Discover page but read "Not evaluated": no warning, no audit result. The other groups keep their audit results. This is the lab's reading of Off, labelled UNVERIFIED.

## S09: A scoped rollout, one group at a time

Switch only {{castTeamB}} to Enforce. Its deny rule blocks. Point at {{castTeamA}} and {{castTeamC}} with the same deny rule: still "Would block". Scoped rollout means a mistake costs one group, not the company.

## S10: Nothing enrolled, an honest empty answer

Press Reset, then Run on Discover. The page says no sensor is reporting and lists nothing, instead of a screen of zeros that looks like a clean bill of health. Try to switch a group to Enforce: it is refused with a named reason (the opt-in first, and with the opt-in ticked, that nothing is enrolled to enforce on).
