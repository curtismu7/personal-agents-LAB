import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { enroll, main, parseConfiguration, LIMITS } from '../enroll.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMP = fs.realpathSync(os.tmpdir());
const DEVICE = 'macbook-test-01';
const LINK = 'https://enrollment.example/enroll?code=one-time-123';
const valid = (link = LINK) => parseConfiguration(`onboarding_url=${link}\ndevice_id=${DEVICE}\n`);
const receiptFile = (dir) => path.join(dir, 'enrollment-receipt.json');
const reads = (dir) => JSON.parse(fs.readFileSync(receiptFile(dir), 'utf8'));

function fixture(t, handler, initial = {}) {
  const dir = fs.mkdtempSync(path.join(TEMP, 'pal-enrollment-'));
  const stateDir = path.join(dir, 'state');
  fs.mkdirSync(stateDir, { mode: 0o700 });
  const config = path.join(dir, 'enrollment.conf');
  fs.writeFileSync(config, `onboarding_url=${initial.link || LINK}\ndevice_id=${initial.deviceId || DEVICE}\n`, { mode: 0o600 });
  const requests = [];
  const server = http.createServer(handler || ((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ installationId: 'installation-loopback-01', enrollmentSecret: 'loopback-only-sentinel' }));
    });
  }));
  const clean = () => fs.rmSync(dir, { recursive: true, force: true });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    let calls = 0;
    const transport = (options, callback) => {
      assert.equal(process.env.HTTP_PROXY || process.env.http_proxy, undefined, 'proxy environment must not affect the loopback test');
      assert.equal(process.env.HTTPS_PROXY || process.env.https_proxy, undefined, 'proxy environment must not affect the loopback test');
      calls += 1;
      assert.equal(options.protocol, 'https:');
      assert.equal(options.hostname, 'enrollment.example');
      assert.equal(options.port, 443);
      // Test-only seam: production always uses node:https directly. No CLI option can set a loopback URL.
      const request = http.request({ ...options, protocol: 'http:', hostname: '127.0.0.1', host: '127.0.0.1', port, path: options.path }, callback);
      const end = request.end.bind(request);
      request.end = (body) => {
        requests.push({ headers: options.headers, url: options.path, body: JSON.parse(body), socket: '127.0.0.1' });
        return end(body);
      };
      return request;
    };
    const closed = new Promise((resolveClosed) => server.once('close', resolveClosed));
    const close = () => { server.closeAllConnections(); server.close(); };
    t.after(async () => { close(); await closed; clean(); });
    resolve({ dir, stateDir, config, requests, transport, calls: () => calls, closeFirstRequest: close });
  }));
}

const run = (f, options = {}) => enroll({ config: valid(), stateDir: f.stateDir, requestImpl: f.transport, ...options });

test('configuration: HTTPS /enroll with only a bounded code and bounded device id', () => {
  assert.deepEqual(valid(), { link: LINK, deviceId: DEVICE });
  for (const [name, config, code] of [
    ['empty file', '', 'device_id_missing_or_invalid'],
    ['missing device', `onboarding_url=${LINK}\n`, 'device_id_missing_or_invalid'],
    ['blank device', `onboarding_url=${LINK}\ndevice_id=\n`, 'device_id_missing_or_invalid'],
    ['unsafe device', `onboarding_url=${LINK}\ndevice_id=../../device\n`, 'device_id_missing_or_invalid'],
    ['http', 'onboarding_url=http://127.0.0.1/enroll?code=x\ndevice_id=d\n', 'onboarding_url_must_be_https'],
    ['userinfo', 'onboarding_url=https://user:pass@enrollment.example/enroll?code=x\ndevice_id=d\n', 'onboarding_url_invalid'],
    ['fragment', 'onboarding_url=https://enrollment.example/enroll?code=x#frag\ndevice_id=d\n', 'onboarding_url_invalid'],
    ['other path', 'onboarding_url=https://enrollment.example/admin?code=x\ndevice_id=d\n', 'onboarding_url_invalid'],
    ['extra query', 'onboarding_url=https://enrollment.example/enroll?code=x&other=y\ndevice_id=d\n', 'onboarding_url_invalid'],
    ['missing code', 'onboarding_url=https://enrollment.example/enroll\ndevice_id=d\n', 'onboarding_url_invalid'],
    ['blank code', 'onboarding_url=https://enrollment.example/enroll?code=\ndevice_id=d\n', 'onboarding_url_invalid'],
    ['spaces in URL', 'onboarding_url=https://enrollment.example/enroll?code=x y\ndevice_id=d\n', 'onboarding_url_invalid'],
    ['duplicate config', `onboarding_url=${LINK}\nonboarding_url=${LINK}\ndevice_id=d\n`, 'config_invalid'],
    ['shell syntax', `onboarding_url=${LINK}\ndevice_id=$(id)\n`, 'device_id_missing_or_invalid'],
    ['long device', `onboarding_url=${LINK}\ndevice_id=${'d'.repeat(LIMITS.deviceChars + 1)}\n`, 'device_id_missing_or_invalid'],
    ['long link', `onboarding_url=https://enrollment.example/enroll?code=${'x'.repeat(2049)}\ndevice_id=d\n`, 'onboarding_url_invalid'],
  ]) assert.throws(() => parseConfiguration(config), (error) => error.code === code, name);
});

test('success: one bounded POST with only device identifier and link; secret is never logged and is root-only 600', async (t) => {
  const f = await fixture(t);
  assert.deepEqual(await run(f), { ok: true, code: 'enrolled', installationId: 'installation-loopback-01' });
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].socket, '127.0.0.1');
  assert.equal(f.requests[0].url, '/enroll?code=one-time-123');
  assert.deepEqual(f.requests[0].body, { deviceId: DEVICE, link: LINK });
  const secret = path.join(f.stateDir, 'enrollment-secret.json');
  assert.equal(fs.statSync(secret).mode & 0o777, 0o600);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(secret, 'utf8'))), ['enrollmentSecret']);
  for (const file of fs.readdirSync(f.dir, { recursive: true })) {
    const full = path.join(f.dir, file);
    if (fs.statSync(full).isFile() && file !== 'enrollment.conf' && file !== 'state/enrollment-secret.json') assert.doesNotMatch(fs.readFileSync(full, 'utf8'), /loopback-only-sentinel|one-time-123/, file);
  }
  const logs = [];
  assert.equal(await main(['--config', f.config, '--state-dir', f.stateDir], (line) => logs.push(line)), 0);
  assert.equal(logs.at(-1), '{"status":"ok","code":"already_enrolled","installationId":"installation-loopback-01"}');
  for (const entry of logs) assert.doesNotMatch(entry, /one-time-123|loopback-only-sentinel/);
  assert.doesNotMatch(JSON.stringify(logs), /one-time-123|loopback-only-sentinel/);
});

test('a durable success suppresses every restart POST and duplicate attempt', async (t) => {
  const f = await fixture(t);
  await run(f);
  assert.deepEqual(await run(f), { ok: true, code: 'already_enrolled', installationId: 'installation-loopback-01' });
  assert.equal((await run(f, { replaceLink: true })).code, 'already_enrolled');
  assert.equal(f.calls(), 1);
});

test('a timeout/restart does not replay a one-time link even when receipt is not durable at server', async (t) => {
  const f = await fixture(t, (req, res) => {
    req.resume();
    req.once('end', () => setTimeout(f.closeFirstRequest, 100)); // deliberately no server response: no receipt
  });
  assert.deepEqual(await run(f, { timeoutMs: 50 }), { ok: false, code: 'request_timeout' });
  assert.equal(reads(f.stateDir).outcome, 'request_timeout');
  assert.deepEqual(await run(f), { ok: false, code: 'duplicate_attempt_blocked' });
  assert.equal(f.calls(), 1);
});

test('recovery requires an explicit replacement link, not the same ambiguous link', async (t) => {
  const f = await fixture(t);
  let interruptedAttempts = 0;
  const interruptedTransport = () => {
    interruptedAttempts += 1;
    return Object.assign(new EventEmitter(), { end() { this.destroy(); this.emit('error', { code: 'ECONNRESET' }); }, destroy() {} });
  };
  assert.equal((await run(f, { requestImpl: interruptedTransport })).code, 'network_unreachable');
  assert.equal((await run(f, { replaceLink: true })).code, 'same_link_replay_refused');
  const next = 'https://enrollment.example/enroll?code=next-one-time-link';
  const result = await enroll({ config: valid(next), stateDir: f.stateDir, replaceLink: true, requestImpl: f.transport });
  assert.equal(result.code, 'enrolled');
  assert.equal(interruptedAttempts, 1);
  assert.equal(f.calls(), 1); // only recovery reaches the fake; no receipt was obtained for the interrupted attempt
  assert.equal(f.requests[0].body.link, next);
  assert.equal(reads(f.stateDir).state, 'enrolled');
});

test('overlapping enrollment processes cannot send the same one-time link twice', async (t) => {
  const f = await fixture(t);
  let respond;
  let sent = 0;
  const transport = (_options, callback) => {
    const request = new EventEmitter();
    request.end = () => {
      sent += 1;
      respond = () => {
        const response = new EventEmitter();
        response.statusCode = 200;
        response.headers = { 'content-type': 'application/json' };
        callback(response);
        response.emit('data', Buffer.from(JSON.stringify({ installationId: 'installation-serialized' })));
        response.emit('end');
      };
    };
    request.destroy = () => {};
    return request;
  };
  const first = run(f, { requestImpl: transport });
  while (!respond) await new Promise((resolve) => setImmediate(resolve));
  await assert.rejects(run(f, { requestImpl: transport }), (error) => error.code === 'attempt_in_progress');
  assert.equal(sent, 1, 'the overlapping invocation is refused before transport');
  respond();
  assert.equal((await first).code, 'enrolled');
  assert.deepEqual(await run(f, { requestImpl: transport }), { ok: true, code: 'already_enrolled', installationId: 'installation-serialized' });
  assert.equal(sent, 1);
});

test('an acquisition failure cannot delete an enrollment lock owned by another process', async (t) => {
  const f = await fixture(t);
  const lock = path.join(f.stateDir, '.enrollment-attempt.lock');
  fs.writeFileSync(lock, '4242\n', { mode: 0o600 });
  const open = fs.openSync;
  fs.openSync = (file, ...rest) => {
    if (file === lock) {
      const error = new Error('injected descriptor exhaustion'); error.code = 'EMFILE'; throw error;
    }
    return open(file, ...rest);
  };
  try { await assert.rejects(run(f), (error) => error.code === 'state_unwritable'); }
  finally { fs.openSync = open; }
  assert.equal(fs.readFileSync(lock, 'utf8'), '4242\n');
  assert.equal(f.calls(), 0);
});

test('replacement without a new secret invalidates the interrupted attempt secret before its success receipt', async (t) => {
  let answer = 0;
  const f = await fixture(t, (req, res) => {
    req.resume(); req.on('end', () => {
      answer += 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ installationId: `installation-${answer}`, ...(answer === 1 ? { enrollmentSecret: 'interrupted-attempt-only-sentinel' } : {}) }));
    });
  });
  const rename = fs.renameSync;
  fs.renameSync = (from, to) => {
    if (to === receiptFile(f.stateDir) && JSON.parse(fs.readFileSync(from, 'utf8')).state === 'enrolled') {
      fs.renameSync = rename;
      const error = new Error('injected interruption after the secret was persisted'); error.code = 'EIO'; throw error;
    }
    return rename(from, to);
  };
  try { await assert.rejects(run(f), (error) => error.code === 'state_unwritable'); } finally { fs.renameSync = rename; }
  assert.equal(reads(f.stateDir).state, 'attempted');
  assert.equal(fs.existsSync(path.join(f.stateDir, 'enrollment-secret.json')), true);
  const next = 'https://enrollment.example/enroll?code=different-replacement-link';
  assert.equal((await enroll({ config: valid(next), stateDir: f.stateDir, replaceLink: true, requestImpl: f.transport })).code, 'enrolled');
  assert.equal(reads(f.stateDir).installationId, 'installation-2');
  assert.equal(fs.existsSync(path.join(f.stateDir, 'enrollment-secret.json')), false, 'a previous installation secret is not retained beside this success');
  assert.equal(f.calls(), 2);
});

test('server expired, used, unknown and generic refusals remain distinct, without retries', async (t) => {
  for (const [status, code] of [[410, 'link_expired'], [409, 'link_used'], [404, 'link_unknown'], [403, 'server_refused'], [500, 'server_refused']]) {
    await t.test(`${status} -> ${code}`, async (t) => {
      const f = await fixture(t, (req, res) => { req.resume(); req.on('end', () => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'refused' })); }); });
      assert.equal((await run(f)).code, code);
      assert.equal((await run(f)).code, 'duplicate_attempt_blocked');
      assert.equal(f.calls(), 1);
    });
  }
});

test('redirects, including loopback redirects and redirects to other origins, are refused and never followed', async (t) => {
  for (const location of ['http://127.0.0.1:1/stolen', 'https://other.invalid/enroll?code=stolen']) {
    await t.test(location, async (t) => {
      let requests = 0;
      const f = await fixture(t, (req, res) => { requests += 1; req.resume(); req.on('end', () => { res.writeHead(302, { location }); res.end(); }); });
      assert.equal((await run(f)).code, 'redirect_refused');
      assert.equal(requests, 1);
    });
  }
});

test('malformed/too-large server responses are terminal and never committed as enrollment', async (t) => {
  for (const [name, respond, code] of [
    ['invalid JSON', (res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{'); }, 'response_invalid'],
    ['wrong type', (res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('{}'); }, 'response_invalid'],
    ['extra field', (res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ installationId: 'id', extra: 'not accepted' })); }, 'response_invalid'],
    ['missing installation ID', (res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); }, 'response_invalid'],
    ['unsafe installation ID', (res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ installationId: '../../other' })); }, 'response_invalid'],
    ['too large', (res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ enrollmentSecret: 'x'.repeat(LIMITS.responseBytes + 1) })); }, 'response_too_large'],
    ['too large redirect', (res) => { res.writeHead(302, { location: 'http://127.0.0.1:1/stolen' }); res.end('x'.repeat(LIMITS.responseBytes + 1)); }, 'response_too_large'],
  ]) await t.test(name, async (t) => {
    const f = await fixture(t, (req, res) => { req.resume(); req.on('end', () => respond(res)); });
    assert.equal((await run(f)).code, code);
    assert.equal(reads(f.stateDir).state, 'attempted');
  });
});

test('unreachable configured endpoint produces a named failure and a durable non-replay marker', async (t) => {
  const dir = fs.mkdtempSync(path.join(TEMP, 'pal-unreachable-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const config = valid();
  const error = { code: 'ECONNREFUSED' };
  // A local socket error preserves the exact network failure handling without leaving this test process.
  const req = new EventEmitter();
  Object.assign(req, { end() { queueMicrotask(() => req.emit('error', error)); }, destroy() {} });
  const result = await enroll({ config, stateDir: dir, requestImpl: () => req });
  assert.equal(result.code, 'network_unreachable');
  assert.equal((await enroll({ config, stateDir: dir, requestImpl: () => req })).code, 'duplicate_attempt_blocked');
});

test('state, receipt and secret symlinks are refused before the symlink target can be changed', async (t) => {
  for (const target of ['state', 'enrollment-receipt.json', 'enrollment-secret.json']) {
    await t.test(target, async (t) => {
      const f = await fixture(t);
      const outside = path.join(f.dir, 'outside');
      if (target !== 'state') fs.writeFileSync(outside, '');
      const link = target === 'state' ? f.stateDir : path.join(f.stateDir, target);
      if (target === 'state') { fs.mkdirSync(outside); fs.rmdirSync(f.stateDir); }
      fs.symlinkSync(outside, link);
      await assert.rejects(run(f), (error) => error.code.endsWith('symlink_refused'));
      assert.equal(target === 'state' ? fs.readdirSync(outside).length : fs.readFileSync(outside, 'utf8'), target === 'state' ? 0 : '');
      assert.equal(f.calls(), 0);
    });
  }
});

test('an invalid receipt fails closed and cannot induce another registration', async (t) => {
  const f = await fixture(t);
  fs.writeFileSync(receiptFile(f.stateDir), '{');
  await assert.rejects(run(f), (error) => error.code === 'state_invalid');
  fs.writeFileSync(receiptFile(f.stateDir), JSON.stringify({ version: 1, linkHash: 'a'.repeat(64), state: 'enrolled', outcome: 'enrolled', installationId: '../../bad' }));
  await assert.rejects(run(f), (error) => error.code === 'state_invalid');
  assert.equal(f.calls(), 0);
});

test('unwritable state is a named refusal', { skip: process.getuid?.() === 0 ? 'root bypasses file permission bits; covered by shell launcher and state validation tests' : false }, async (t) => {
  const f = await fixture(t);
  fs.chmodSync(f.stateDir, 0o500);
  await assert.rejects(run(f), (error) => error.code === 'state_unwritable');
  assert.equal(f.calls(), 0);
});

test('nonzero CLI exits refuse missing/hostile/misdirected configuration, never logging secrets or a link', async (t) => {
  const dir = fs.mkdtempSync(path.join(TEMP, 'pal-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const output = [];
  assert.equal(await main(['--config', path.join(dir, 'absent'), '--state-dir', path.join(dir, 'state')], (x) => output.push(x)), 1);
  assert.equal(await main(['--bad'], (x) => output.push(x)), 2);
  assert.equal(await main(['--config', 'relative', '--state-dir', 'relative'], (x) => output.push(x)), 1);
  assert.deepEqual(output.map((x) => JSON.parse(x).code), ['config_unreadable', 'arguments_invalid', 'state_unreadable']);
});

test('thin shell launcher locates an injected runtime, handles spaces, refuses missing runtime/client, and never sources configuration', (t) => {
  const dir = fs.mkdtempSync(path.join(TEMP, 'pal launcher '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const launcher = path.join(ROOT, 'payload/usr/local/libexec/personal-agents-enroll.sh');
  const libexec = path.join(dir, 'lib exec');
  const client = path.join(libexec, 'personal-agents-enroll.mjs');
  fs.mkdirSync(libexec, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'enroll.mjs'), client);
  fs.copyFileSync(launcher, path.join(libexec, 'personal-agents-enroll.sh'));
  const config = path.join(dir, 'enroll.conf');
  fs.writeFileSync(config, 'onboarding_url=https://enrollment.example/enroll?code=x\ndevice_id=d\nPWNED=not-sourced\n');
  const state = path.join(dir, 'state');
  assert.deepEqual(fs.readdirSync(dir), ['enroll.conf', 'lib exec']);
  const args = { ...process.env, MDM_LIBEXEC: path.dirname(client), MDM_CONFIG: config, MDM_STATE_DIR: state, MDM_NODE_BIN: process.execPath, PATH: '/usr/bin:/bin' };
  const invoke = () => spawnSync('sh', [launcher], { env: args, encoding: 'utf8', timeout: 5000 });
  const invalid = invoke();
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /config_invalid/);
  assert.equal(invalid.stderr.includes('not-sourced'), false);
  assert.equal(fs.existsSync(state), false, 'invalid config never creates state or sends');
  const noNode = spawnSync('sh', [launcher], { env: { ...args, MDM_NODE_BIN: path.join(dir, 'missing node') }, encoding: 'utf8' });
  assert.equal(noNode.status, 1);
  assert.match(noNode.stderr, /node_runtime_missing/);
  const noClient = spawnSync('sh', [launcher], { env: { ...args, MDM_LIBEXEC: path.join(dir, 'missing') }, encoding: 'utf8' });
  assert.equal(noClient.status, 1);
  assert.match(noClient.stderr, /enrollment_client_missing/);
  assert.equal(spawnSync('/bin/sh', ['-n', launcher]).status, 0);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
});

test('launcher rejects a Node runtime older than 26 before reading or sending configuration', (t) => {
  const dir = fs.mkdtempSync(path.join(TEMP, 'pal-old-node-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = path.join(dir, 'personal-agents-enroll.mjs');
  fs.copyFileSync(path.join(ROOT, 'enroll.mjs'), client);
  const oldNode = path.join(dir, 'old node');
  fs.writeFileSync(oldNode, '#!/bin/sh\n[ "$1" = "--input-type=module" ] && exit 1\nexit 99\n', { mode: 0o700 });
  const result = spawnSync('sh', [path.join(ROOT, 'payload/usr/local/libexec/personal-agents-enroll.sh')], { env: { ...process.env, MDM_LIBEXEC: dir, MDM_NODE_BIN: oldNode, MDM_CONFIG: path.join(dir, 'missing'), MDM_STATE_DIR: path.join(dir, 'state') }, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /node_runtime_too_old/);
  assert.equal(fs.existsSync(path.join(dir, 'state')), false);
});
