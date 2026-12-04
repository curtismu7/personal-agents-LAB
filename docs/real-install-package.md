# Genuine macOS enrollment install package

`install-package/` builds a genuine macOS installer payload and, on macOS, a versioned `.pkg`. It includes a thin POSIX shell entrypoint, a bounded Node.js HTTPS enrollment client, and a LaunchDaemon template. The existing Mock UI, mock fleet, scenarios, mode contract and device/tenant settings are unchanged.

**Scope:** locally testable enrollment against a configured onboarding endpoint. It does **not** verify an actual MDM-managed device, browser/device signals, or an Endpoint Controller's compatibility.

## MDM delivery mapping

Build on an unprivileged Mac (never as root):

```sh
sh install-package/build-package.sh --output "$TMPDIR/personal-agents-package"
```

The output includes `payload/` and `personal-agents-enrollment-0.1.0.pkg`. `pkgbuild` is required for the `.pkg`; `--payload-only` works without it. No tenant, onboarding link, device ID, token or credential is embedded.

| Artifact | Package destination | Owner delivery/configuration |
|---|---|---|
| `personal-agents-enroll.sh` | `/usr/local/libexec/personal-agents-enroll.sh` | Thin shell launcher, handled silently as root by the daemon. No MDM-supplied shell is evaluated. |
| `personal-agents-enroll.mjs` | `/usr/local/libexec/personal-agents-enroll.mjs` | HTTPS enrollment, atomic state, strict request/response validation. Node 26 or newer is a device prerequisite. The launcher looks in Homebrew/local standard paths; it does not download Node. |
| `com.pingidentity.personal-agents-enroll.plist` | `/Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist` | `RunAtLoad=true`, `StartInterval=900`, `ThrottleInterval=60`. Jamf policy/package installs the payload; a macOS Configuration Profile may deliver a file under `/Library/Application Support/PersonalAgentsLab/`. Intune delivers the `.pkg` as a macOS LOB app and configuration through its supported custom/profile mechanism. Exact profile keys depend on the MDM's file-delivery feature, not on a shell expression. |
| Per-device `enrollment.conf` | `/Library/Application Support/PersonalAgentsLab/enrollment.conf` | MDM-substituted `onboarding_url` and `device_id`, root-owned, mode 600. Use `install-package/enrollment.conf.example` as the shape. Do not assume jamf script parameters are safe in this file: substitute simple data values only. |
| State | `/Library/Application Support/PersonalAgentsLab/state/` | Created root-only. Receipt/secret files are mode 600. Do not manage/delete it as part of a recurring policy. |

The daemon's log is `/Library/Logs/PersonalAgentsLab/enrollment.log`. The administrator must create `/Library/Logs/PersonalAgentsLab` together with the root-owned per-device config. Tests never create either production path and perform no launchd operation. Installation and daemon loading are **owner-run**, not performed by the build or tests:

```sh
# Owner-only managed-device operations, shown for review; do not run in this lab session.
sudo installer -pkg personal-agents-enrollment-0.1.0.pkg -target /
sudo launchctl bootstrap system /Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist
```

The daemon retries only when there is no durable receipt, or when explicitly told that a prior inconclusive link has been replaced. Each launch performs at most one enrollment attempt. Its 15-minute interval therefore cannot produce a registration retry loop.

## Configuration and wire contract

The production URL must be exactly `https://<endpoint>/enroll?code=<one-time-code>`, at most 2048 characters. Other paths/query fields, `http:`, userinfo, fragments, embedded credentials, unsafe code characters and duplicate config keys are refused. Device IDs are bounded to 128 ASCII letters, digits, `.`, `_` and `-` (must start alphanumeric). The client reads only its config and state paths; it does not inspect device management status.

The one request is `POST` to that same configured origin/path/query, `Accept`/`Content-Type: application/json`, with only:

```json
{"deviceId":"device-id","link":"https://endpoint.example/enroll?code=one-time-code"}
```

The link (including its one-time code) is needed by this deliberately minimal enrollment contract. It is never logged by the client. Redirects and cross-origin redirects are refused before following. DNS resolution stays with Node's normal HTTPS client: it may resolve only the one configured `https:` endpoint; there is no list, proxy setting, URL-derived shell command, or other outbound client. A custom CA, if the installation needs one, is an owner-managed system trust setting; the package does not disable certificate validation or configure proxies.

The total request deadline is 5 seconds and the response is limited to 16 KiB. Accept exactly `200`, JSON `Content-Type`, and:

```json
{"installationId":"installation-id","enrollmentSecret":"optional-server-value"}
```

An installation ID is at most 128 letters/digits/`.`, `_`, `:` or `-`; an optional secret is nonempty and at most 4096 characters. Extra fields, malformed JSON, other response types, unsafe IDs and excessive sizes fail closed. A secret is written as `enrollment-secret.json` with mode 600 and never logged. JSON diagnostic output contains named state/outcome codes and an installation ID only—not config, link, one-time code, request body or secret.

Server results are differentiated by status: `404 link_unknown`, `409 link_used`, `410 link_expired`, other error statuses `server_refused`, redirects `redirect_refused`, too large `response_too_large`, timeouts `request_timeout`, network errors `network_unreachable`.

## Once-only, recovery, and the important interruption limitation

Before the first POST, the client atomically writes `enrollment-receipt.json`, `fsync`s the file and parent directory, and marks an attempt. Every later launch checks that receipt. A completed enrollment is idempotent locally and makes no request. Failure outcomes remain distinct in the receipt but are not automatically retried.

**If the process or Mac is interrupted before a durable server receipt, the client cannot know whether the server consumed the one-time link. It MUST NOT replay that link automatically.** A restart reports `duplicate_attempt_blocked`. Even a later `200` stored locally does not prove what was written durably in the remote product's database.

After a terminal link refusal, or an uncertain timeout/interruption, obtain a newly issued link from the owner/administrator. Replace the per-device config, then perform one explicit owner recovery:

```sh
sudo /opt/homebrew/bin/node /usr/local/libexec/personal-agents-enroll.mjs \
  --config "/Library/Application Support/PersonalAgentsLab/enrollment.conf" \
  --state-dir "/Library/Application Support/PersonalAgentsLab/state" --replace-link
```

`--replace-link` refuses the exact same link; a different link is mandatory. It is not a general retry option. A successful existing enrollment remains unchanged. State/receipt/secret paths may not be symlinks; ordinary state structure and JSON are validated before network access. This protects against an unsafe local state path, not against a malicious root administrator, who already controls the device.

### Interrupted local transaction recovery

The lock prevents concurrent use of a one-time link, but a killed process can leave `.enrollment-attempt.lock` behind. The launcher does not delete it automatically: an interrupted request may still have consumed the link. Stop the LaunchDaemon and every enrollment process, confirm none is running, remove only that lock file, update `enrollment.conf` with a **new** one-time link, then run the explicit `--replace-link` command above. Never re-run the ambiguous old link or clear an `attempted` receipt to force a retry.

The durable receipt is intentionally fail-closed, but it is not a multi-file atomic transaction. If the process dies after removing the interrupted attempt's old secret and before committing a replacement's enrolled receipt, that old secret cannot be recovered locally. The receipt remains `attempted`; recovery requires another replacement link and the service must issue the appropriate credential. Do not copy a secret between installations. Root filesystem snapshots/backups and server-side credential revocation are operational responsibilities, not features of this package.

## Verification and unverified deployment

Tests use an in-process HTTP fake on `127.0.0.1` at an OS-assigned port, a temporary state directory, and injected transport. The valid client configuration remains an HTTPS `.example` URL; the production entrypoint has no loopback escape. No real service, tenant, device, MDM, daemon or credential is used. Test request fields are checked, failure/refusal/symlink/restart/replacement cases are explicit, and the shell launcher is checked for spaces/missing prerequisites rather than invoking launchd.

```sh
npm run test:install-package
sh -n install-package/payload/usr/local/libexec/personal-agents-enroll.sh
shellcheck -s sh install-package/payload/usr/local/libexec/personal-agents-enroll.sh install-package/build-package.sh
sh install-package/build-package.sh --output "$TMPDIR/personal-agents-package-inspection"
xar -xf "$TMPDIR/personal-agents-package-inspection/personal-agents-enrollment-0.1.0.pkg" -C "$TMPDIR/package-expanded"
```

Real Jamf/Intune package delivery, silently managed-device execution, daemon behavior on a managed Mac, production Node installation, Endpoint Controller API compatibility, enrollment consumption semantics, server receipt durability, and production signing/notarization are **UNVERIFIED until owner-run**. The generated `.pkg` is unsigned and is not a production-signed/notarized distribution artifact.
