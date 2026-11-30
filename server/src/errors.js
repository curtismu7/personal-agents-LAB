// Named errors. The API maps `status` to the HTTP status and answers { error: code, message }.
export class LabError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'LabError';
    this.code = code;
    this.status = status;
  }
}
export const invalidRequest = (message) => new LabError('invalid_request', message);
export const badName = (message) => new LabError('bad_name', message);
export const unknownEndpoint = () => new LabError('unknown_endpoint', 'no such endpoint', 404);
export const unknownScope = () => new LabError('unknown_scope', 'no such rollout group', 404);
export const unknownApp = () => new LabError('unknown_app', 'no such AI app in the lab catalog', 404);
export const badMode = (modes) => new LabError('bad_mode', `mode must be one of ${modes.join(', ')}`);
export const badAction = (actions) => new LabError('bad_action', `action must be one of ${actions.join(', ')}`);
export const badNamespace = (message) => new LabError('bad_namespace', message);
export const enforceNeedsOptIn = () => new LabError('enforce_needs_opt_in', 'Enforcement is opt-in: confirm that this group opts in to enforcement.', 409);
export const enforceNeedsAuditFirst = () => new LabError('enforce_needs_audit_first', 'This group has not been evaluated in audit mode yet. Run discovery while it is in audit, read what would be blocked, then switch it to enforce (lab rule, UNVERIFIED).', 409);
export const scopeEmpty = () => new LabError('scope_empty', 'No enrolled endpoint belongs to this group, so there is nothing to enforce on. Enroll an endpoint first.', 409);
export const noNamedNamespace = () => new LabError('no_named_namespace', 'A cluster group enforces only in namespaces that are named for it. Name at least one namespace first.', 409);
export const linkUnknown = () => new LabError('link_unknown', 'No such onboarding link. The agent cannot register with it.', 404);
export const linkUsed = () => new LabError('link_used', 'This onboarding link was already used. A link works once.', 409);
export const linkExpired = () => new LabError('link_expired', 'This onboarding link has expired on the lab clock. Issue a new one.', 410);
export const noZeroTouchPath = (name) => new LabError('no_zero_touch_path', `${name} has no zero-touch path in this lab: only Jamf, Intune and the node-sensor daemon set push an onboarding link by themselves. A device outside them gets its link from an administrator, one device at a time.`, 409);
export const alreadyEnrolled = () => new LabError('already_enrolled', 'This endpoint is already enrolled.', 409);
export const tooMany = (what, max) => new LabError('limit_reached', `the lab keeps at most ${max} ${what}`, 409);
export const realNotAvailable = (message) => new LabError('real_not_available', message, 409);
