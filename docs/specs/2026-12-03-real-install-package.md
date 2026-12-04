# Real endpoint enrollment install package spec

**Status:** implemented; local verification passed 2026-12-03; independent diff review and owner-run deployment pending  **Owner:** Curtis Muir  **Tier:** Demo (Tier 2)

## Goal
Produce a real, locally verifiable macOS endpoint-agent enrollment package: a small launch daemon invoked by Jamf/Intune configuration, reads a one-time HTTPS onboarding link, registers silently with the configured server, and stores only an installation identifier/state. MDM/device execution remains explicitly owner-run.

## Acceptance criteria
1. Build script creates a versioned payload with a Node-free executable/shell entrypoint, LaunchDaemon plist and documented MDM delivery mapping. Nothing embeds a tenant, link, token or credential.
2. A launch-time environment/config file accepts an HTTPS onboarding URL only; it must have bounded length, no userinfo/fragments and only permitted path/query fields. Invalid/missing links fail safely with named logs.
3. Each one-time link is attempted once. A durable receipt prevents duplicate registration/retry loops; expired, used, unknown, refused and unreachable server responses remain distinct.
4. POST contains only bounded device identifier/link. Server response is bounded and validated; returned enrollment secrets, if any, are never logged and are written root-only mode 600.
5. Tests use a loopback fake enrollment server and a temporary directory: successful enrollment, replay blocked, expired/refused link, malformed response, network timeout and restart do not duplicate a successful registration.
6. Documentation states precisely that real Jamf/Intune deployment, silently managed-device execution and product Endpoint Controller compatibility are UNVERIFIED until owner-run.

## Unhappy paths
Empty/expired/replayed link; symlinked state path; unwritable state; HTTP redirect; HTTP URL; too-large response; missing device ID; interrupted registration with no server receipt (must be explained, not claimed idempotent).

## Out of scope
Signed/notarized production installer, production endpoint agent, actual cloud service or MDM tenant changes, privileged execution on this Mac, a simulated Real mode merely pointing to the existing mock. A testable genuine package is the target.

## Protected / must not break
Existing mock UI/scenarios and its mode contract, no changes to device settings without explicit owner execution, no external calls in tests or Mock, no arbitrary remote command execution.

## Verification plan
Shell/unit tests on fake loopback server in temp root, shell syntax/lint available tools, `pkgbuild --analyze`/package inspection if supported, output in scratchpad, independent diff review, owner-only managed-device deployment.

## Verification evidence (2026-12-03)

- `npm run test:install-package`: **36 tests, 36 pass, 0 fail, 0 skipped**. Covers strict URL/config parsing; one bounded POST; secret handling; success/restart/replay; timeout without server receipt; explicit different-link recovery; expired/used/unknown/refused responses; redirect refusal including oversized redirects; malformed/oversized responses; unreachable network; state/receipt/secret symlinks; invalid and unwritable state; CLI/launcher prerequisites; and package construction/inspection. Actual sockets are ephemeral-loopback only through an injected test transport while client options remain configured for HTTPS.
- `sh -n` and `shellcheck -s sh` on both shell scripts: exit 0, no findings. LaunchDaemon `plutil -lint`: OK.
- `node --test server/test/static.test.js`: **4 tests, 4 pass, 0 fail**, including host, attribution and unchanged explicit-unverified checks.
- `pkgbuild --analyze`: exit 0, empty component list. Built `personal-agents-enrollment-0.1.0.pkg` under `$TMPDIR/mdm-final-inspection`; `xar` contains `Bom`, `Payload`, `PackageInfo`. `PackageInfo` passed `xmllint --noout` and declares identifier `com.pingidentity.personal-agents-enroll`, version `0.1.0`, install location `/`, `auth="root"`. Full payload expansion contains exactly the launcher/client (mode 755) and plist (mode 644).
- `pkgutil --check-signature`: **no signature** (exit 1, expected); this is not a signed/notarized production distribution artifact.
- No `installer`, `launchctl`, real external enrollment call, MDM/tenant/device operation or credential generation was performed. The existing Mock UI/scenarios and mode contract were not changed.
- **Independent diff review has not been performed.** Real Jamf/Intune delivery, silently managed-device execution, daemon behavior, Node installation, Endpoint Controller compatibility, enrollment consumption semantics and server receipt durability remain **UNVERIFIED until owner-run**. An interrupted attempt without a durable server receipt cannot safely replay its one-time link; explicit replacement-link recovery is required.
