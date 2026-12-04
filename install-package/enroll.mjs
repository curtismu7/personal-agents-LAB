#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const LIMITS = Object.freeze({ linkChars: 2048, deviceChars: 128, responseBytes: 16 * 1024, secretChars: 4096, timeoutMs: 5000 });
const ATTEMPT = 1;
const failure = (code) => Object.assign(new Error(code), { code });
const exactKeys = (value, allowed) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).every((key) => allowed.includes(key));
const safeString = (value, max, pattern) => typeof value === 'string' && value.length >= 1 && value.length <= max && pattern.test(value);

export function parseConfiguration(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 8192 || text.includes('\0')) throw failure('config_invalid');
  const values = {};
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const match = /^(onboarding_url|device_id)=(.*)$/.exec(line);
    if (!match || Object.hasOwn(values, match[1])) throw failure('config_invalid');
    values[match[1]] = match[2];
  }
  if (Object.keys(values).length !== 2 || !safeString(values.device_id, LIMITS.deviceChars, /^[A-Za-z0-9][A-Za-z0-9._-]*$/)) throw failure('device_id_missing_or_invalid');
  const raw = values.onboarding_url;
  if (!safeString(raw, LIMITS.linkChars, /^[\x21-\x7e]+$/)) throw failure('onboarding_url_invalid');
  let url;
  try { url = new URL(raw); } catch { throw failure('onboarding_url_invalid'); }
  if (url.protocol !== 'https:') throw failure('onboarding_url_must_be_https');
  if (url.username || url.password || url.hash || url.pathname !== '/enroll') throw failure('onboarding_url_invalid');
  if ([...url.searchParams.keys()].length !== 1 || !url.searchParams.has('code')) throw failure('onboarding_url_invalid');
  const code = url.searchParams.get('code');
  if (!safeString(code, 256, /^[A-Za-z0-9._~-]+$/)) throw failure('onboarding_url_invalid');
  return { link: url.href, deviceId: values.device_id };
}

function assertStateRoot(stateDir) {
  // The state root must be absolute; check every existing ancestor for link substitution.
  const parts = path.parse(stateDir);
  if (!parts.root || !path.isAbsolute(stateDir) || stateDir === parts.root) throw failure('state_unreadable');
  let current = parts.root;
  for (const part of stateDir.slice(parts.root.length).split(path.sep).filter(Boolean)) {
    if (part === '..') throw failure('state_unreadable');
    current = path.join(current, part);
    let stat;
    try { stat = fs.lstatSync(current); } catch (error) {
      if (error.code !== 'ENOENT') throw failure('state_unreadable');
      break;
    }
    if (stat.isSymbolicLink() && current !== stateDir) throw failure('state_symlink_refused');
    if (current !== stateDir && !stat.isDirectory()) throw failure('state_unwritable');
  }
  try {
    fs.mkdirSync(stateDir, { mode: 0o700 });
    fs.accessSync(stateDir, fs.constants.W_OK | fs.constants.X_OK);
  } catch (error) { if (error.code !== 'EEXIST') throw failure('state_unwritable'); }
  const finalStat = fs.lstatSync(stateDir);
  if (finalStat.isSymbolicLink()) throw failure('state_symlink_refused');
  if (!finalStat.isDirectory()) throw failure('state_unwritable');
}

function assertRegularFile(file, code = 'state_symlink_refused') {
  let stat;
  try { stat = fs.lstatSync(file); } catch (error) { if (error.code === 'ENOENT') return false; throw failure('state_unreadable'); }
  if (stat.isSymbolicLink()) throw failure(code);
  if (!stat.isFile()) throw failure('state_unreadable');
  return true;
}

function writeDurable(file, value) {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  let handle;
  try {
    handle = fs.openSync(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
    fs.writeFileSync(handle, `${JSON.stringify(value)}\n`, 'utf8');
    fs.fsyncSync(handle);
    fs.closeSync(handle); handle = undefined;
    fs.renameSync(temporary, file);
    fs.chmodSync(file, 0o600);
    const directory = fs.openSync(path.dirname(file), fs.constants.O_RDONLY);
    try { fs.fsyncSync(directory); } finally { fs.closeSync(directory); }
  } catch (error) {
    if (handle !== undefined) { try { fs.closeSync(handle); } catch {} }
    try { fs.unlinkSync(temporary); } catch {}
    throw failure('state_unwritable');
  }
}

function acquireAttemptLock(stateDir) {
  // The lock covers replacement receipt changes as well as new attempts: two recovery CLIs must never share one-time-link state.
  const lockPath = path.join(stateDir, '.enrollment-attempt.lock');
  let handle;
  let acquired = false;
  try {
    handle = fs.openSync(lockPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
    acquired = true;
    fs.writeFileSync(handle, `${process.pid}\n`, 'utf8');
    fs.closeSync(handle); handle = undefined;
  } catch (error) {
    if (handle !== undefined) { try { fs.closeSync(handle); } catch {} }
    if (error.code === 'EEXIST') throw failure('attempt_in_progress');
    if (acquired) { try { fs.unlinkSync(lockPath); } catch {} }
    throw failure('state_unwritable');
  }
  return () => { try { fs.unlinkSync(lockPath); } catch {} };
}

function readReceipt(file) {
  if (!assertRegularFile(file)) return null;
  let receipt;
  try { receipt = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw failure('state_invalid'); }
  if (!exactKeys(receipt, ['version', 'linkHash', 'state', 'outcome', 'installationId'])
    || receipt.version !== ATTEMPT || safeString(receipt.linkHash, 64, /^[a-f0-9]{64}$/) === false
    || !['attempted', 'enrolled'].includes(receipt.state) || !safeString(receipt.outcome, 64, /^[a-z][a-z0-9_]+$/)
    || (receipt.state === 'enrolled'
      ? !safeString(receipt.installationId, 128, /^[A-Za-z0-9._:-]+$/) || receipt.outcome !== 'enrolled'
      : receipt.installationId !== null || receipt.outcome === 'enrolled')) throw failure('state_invalid');
  return receipt;
}

function requestEnrollment(config, { timeoutMs, requestImpl }) {
  const url = new URL(config.link);
  const body = JSON.stringify({ deviceId: config.deviceId, link: config.link });
  const options = {
    protocol: url.protocol, hostname: url.hostname, port: url.port || 443,
    method: 'POST', path: `${url.pathname}${url.search}`,
    headers: { accept: 'application/json', 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
  };
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (error) reject(error); else resolve(value);
    };
    // This is a whole-request deadline, not a socket-idle timeout: a slow drip cannot extend it.
    const timer = setTimeout(() => { request.destroy(); done(failure('request_timeout')); }, timeoutMs);
    const request = (requestImpl || https.request)(options, (response) => {
      const buffers = []; let size = 0; let oversized = false;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > LIMITS.responseBytes) { oversized = true; response.destroy(); request.destroy(); done(failure('response_too_large')); return; }
        buffers.push(chunk);
      });
      response.on('error', () => done(failure('network_unreachable')));
      response.on('end', () => {
        if (oversized) return;
        if (response.statusCode >= 300 && response.statusCode < 400) { done(failure('redirect_refused')); return; }
        if (response.statusCode !== 200) {
          let serverCode = '';
          try { const value = JSON.parse(Buffer.concat(buffers).toString('utf8')); serverCode = typeof value.error === 'string' ? value.error : ''; } catch {}
            const known = { 404: 'link_unknown', 409: 'link_used', 410: 'link_expired' };
          done(failure(known[response.statusCode] || (response.statusCode >= 400 || serverCode === 'refused' ? 'server_refused' : 'http_unexpected')));
          return;
        }
        let value;
        try {
          if (!/^application\/json(?:\s*;|\s*$)/i.test(response.headers['content-type'] || '')) throw new Error('content type');
          value = JSON.parse(Buffer.concat(buffers).toString('utf8'));
        } catch { done(failure('response_invalid')); return; }
        if (!exactKeys(value, ['installationId', 'enrollmentSecret']) || !safeString(value.installationId, 128, /^[A-Za-z0-9._:-]+$/)
          || (Object.hasOwn(value, 'enrollmentSecret') && !safeString(value.enrollmentSecret, LIMITS.secretChars, /^[^\0]+$/))) {
          done(failure('response_invalid')); return;
        }
        done(null, value);
      });
    });
    request.on('error', () => done(failure('network_unreachable')));
    request.end(body);
  });
}

export async function enroll({ config, stateDir, replaceLink = false, timeoutMs = LIMITS.timeoutMs, requestImpl }) {
  assertStateRoot(stateDir);
  const receiptPath = path.join(stateDir, 'enrollment-receipt.json');
  const secretPath = path.join(stateDir, 'enrollment-secret.json');
  const releaseAttempt = acquireAttemptLock(stateDir);
  try {
    assertRegularFile(secretPath, 'secret_symlink_refused');
    const receipt = readReceipt(receiptPath);
    if (receipt?.state === 'enrolled') return { ok: true, code: 'already_enrolled', installationId: receipt.installationId };
    const linkHash = createHash('sha256').update(config.link).digest('hex');
    if (receipt) {
      if (!replaceLink) return { ok: false, code: 'duplicate_attempt_blocked' };
      if (receipt.linkHash === linkHash) return { ok: false, code: 'same_link_replay_refused' };
      const replacement = { version: ATTEMPT, linkHash, state: 'attempted', outcome: 'replacement_pending', installationId: null };
      writeDurable(`${receiptPath}.replacement`, replacement);
      try { fs.renameSync(`${receiptPath}.replacement`, receiptPath); } catch {
        try { fs.unlinkSync(`${receiptPath}.replacement`); } catch {}
        throw failure('state_unwritable');
      }
    }
    // Durable BEFORE network I/O. This intentionally makes an interrupted attempt non-retryable.
    const record = (outcome, installationId = null, state = 'attempted') => writeDurable(receiptPath, { version: ATTEMPT, linkHash, state, outcome, installationId });
    assertRegularFile(receiptPath);
    record('attempt_started');
    let response;
    try { response = await requestEnrollment(config, { timeoutMs, requestImpl }); }
    catch (error) {
      const code = error.code && /^[a-z][a-z0-9_]+$/.test(error.code) ? error.code : 'network_unreachable';
      record(code);
      return { ok: false, code };
    }
    assertRegularFile(secretPath, 'secret_symlink_refused');
    if (Object.hasOwn(response, 'enrollmentSecret')) {
      writeDurable(secretPath, { enrollmentSecret: response.enrollmentSecret });
    } else if (assertRegularFile(secretPath, 'secret_symlink_refused')) {
      // Previous-attempt credentials must not be associated with a different installation's successful receipt.
      try { fs.unlinkSync(secretPath); } catch { throw failure('state_unwritable'); }
    }
    record('enrolled', response.installationId, 'enrolled');
    return { ok: true, code: 'enrolled', installationId: response.installationId };
  } finally { releaseAttempt(); }
}

function parseArgs(argv) {
  const options = { config: '/Library/Application Support/PersonalAgentsLab/enrollment.conf', stateDir: '/Library/Application Support/PersonalAgentsLab/state', replaceLink: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--replace-link') options.replaceLink = true;
    else if (['--config', '--state-dir'].includes(argv[index]) && argv[index + 1]) {
      options[argv[index] === '--config' ? 'config' : 'stateDir'] = argv[++index];
    } else throw failure('arguments_invalid');
  }
  return options;
}

export async function main(argv = process.argv.slice(2), log = console.error) {
  let options;
  try { options = parseArgs(argv); } catch (error) { log(JSON.stringify({ status: 'refused', code: error.code })); return 2; }
  try {
    if (options.config.length > 4096 || options.stateDir.length > 4096 || !path.isAbsolute(options.stateDir)) throw failure('state_unreadable');
    let text;
    try { text = fs.readFileSync(options.config, 'utf8'); } catch { throw failure('config_unreadable'); }
    const result = await enroll({ config: parseConfiguration(text), stateDir: options.stateDir, replaceLink: options.replaceLink });
    log(JSON.stringify({ status: result.ok ? 'ok' : 'failed', code: result.code, ...(result.installationId ? { installationId: result.installationId } : {}) }));
    return result.ok ? 0 : 1;
  } catch (error) {
    log(JSON.stringify({ status: 'failed', code: error.code || 'state_unreadable' }));
    return 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) process.exitCode = await main();
