import { expectFreshWorkspace, workspaceFetch } from "./workspace";

// Every call returns { ok, status, body } and never throws: a refusal (400, 403, 409) is data with a code and a message, and a body that is not JSON
// (a proxy's 502 page) becomes { error, message } so the page always has a sentence to show (rule 23).
const asBody = (r, body) => (body && typeof body === "object" ? body : { error: "bad_response", message: `The lab answered HTTP ${r.status} without a JSON body` });
async function call(method, url, payload) {
  let r;
  try { r = await workspaceFetch(url, { method, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }); } catch { return { ok: false, status: 0, body: { error: "unreachable", message: "The lab server did not answer. Is it running?" } }; }
  let body = null;
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body: asBody(r, body) };
}
const q = (v) => (v ? `?vertical=${encodeURIComponent(v)}` : "");

export const getInfo = () => call("GET", "/api/info");
export const getStories = (vertical) => call("GET", `/api/stories${q(vertical)}`);
export const getDiagram = (name, vertical) => call("GET", `/api/diagram?name=${encodeURIComponent(name)}${vertical ? `&vertical=${encodeURIComponent(vertical)}` : ""}`);
export const getFleet = (vertical) => call("GET", `/api/fleet${q(vertical)}`);
export const getFindings = (vertical) => call("GET", `/api/findings${q(vertical)}`);
export const getScenarios = () => call("GET", "/api/scenarios");
export const postRun = (scopeId, vertical) => call("POST", `/api/run${q(vertical)}`, scopeId ? { scopeId } : {});
export const postScenario = (id, vertical) => call("POST", `/api/scenario/${encodeURIComponent(id)}${q(vertical)}`, {});
export const postLink = (deviceId) => call("POST", "/api/enroll/link", { deviceId });
export const postRegister = (token) => call("POST", "/api/enroll/register", { token });
export const postChannel = (channel) => call("POST", "/api/enroll/channel", { channel });
export const postAdvance = (ms) => call("POST", "/api/clock/advance", { ms });
export const postDevice = (device) => call("POST", "/api/devices", device);
export const postScope = (name) => call("POST", "/api/scopes", { name });
export const putEndpointScope = (id, scopeId) => call("PUT", `/api/endpoints/${encodeURIComponent(id)}/scope`, { scopeId });
export const putMode = (scopeId, mode, optIn) => call("PUT", `/api/scopes/${encodeURIComponent(scopeId)}/mode`, optIn === undefined ? { mode } : { mode, optIn });
export const putRule = (scopeId, appId, action) => call("PUT", `/api/scopes/${encodeURIComponent(scopeId)}/rules`, { appId, action });
export const putNamespace = (scopeId, name, named) => call("PUT", `/api/scopes/${encodeURIComponent(scopeId)}/namespaces`, { name, named });
export const getObservability = () => call("GET", "/api/run-observability");
export const postReset = async () => { const r = await call("POST", "/api/reset", {}); if (r.ok) expectFreshWorkspace(); return r; }; // the next call rebuilds this tab's workspace on purpose
// Rule 19: the server-side Mock/Real toggle: exactly { source }. A 409 (Real not available) comes back as data with the reason.
export const setMode = (source) => call("POST", "/api/mode", { source });
