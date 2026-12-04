import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'pal-package-'));
test.after(() => fs.rmSync(output, { recursive: true, force: true }));
const build = spawnSync('sh', [path.join(ROOT, 'build-package.sh'), '--output', path.join(output, 'package'), '--version', '0.1.1'], { encoding: 'utf8', timeout: 20000 });
test('builds a real versioned payload and pkg without running installer/launchctl', { skip: process.platform !== 'darwin' && 'pkgbuild and xar are macOS tools; the payload build itself is covered on every platform by the --payload-only test below' }, () => {
  assert.equal(build.status, 0, build.stderr);
  assert.match(build.stdout, /payload=/);
  assert.match(build.stdout, /personal-agents-enrollment-0\.1\.1\.pkg/);
  const root = path.join(output, 'package');
  for (const file of [
    'payload/usr/local/libexec/personal-agents-enroll.sh',
    'payload/usr/local/libexec/personal-agents-enroll.mjs',
    'payload/Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist',
    'personal-agents-enrollment-0.1.1.pkg',
  ]) assert.ok(fs.statSync(path.join(root, file)).isFile(), file);
  for (const file of ['payload/usr/local/libexec/personal-agents-enroll.sh', 'payload/usr/local/libexec/personal-agents-enroll.mjs']) assert.equal(fs.statSync(path.join(root, file)).mode & 0o777, 0o755);
  const packageFile = path.join(root, 'personal-agents-enrollment-0.1.1.pkg');
  const expanded = path.join(output, 'expanded');
  fs.mkdirSync(expanded);
  const xar = spawnSync('xar', ['-xf', packageFile], { encoding: 'utf8', cwd: expanded });
  assert.equal(xar.status, 0, xar.stderr);
  const info = fs.readFileSync(path.join(expanded, 'PackageInfo'), 'utf8');
  assert.match(info, /identifier="com\.pingidentity\.personal-agents-enroll"/);
  assert.match(info, /version="0\.1\.1"/);
  assert.match(info, /install-location="\/"/);
  assert.match(info, /auth="root"/);
  assert.match(info, /<payload [^>]*installKBytes="\d+"/);
  const payload = spawnSync('tar', ['-xzf', path.join(expanded, 'Payload'), '-C', expanded], { encoding: 'utf8' });
  assert.equal(payload.status, 0, payload.stderr);
  for (const file of ['usr/local/libexec/personal-agents-enroll.sh', 'usr/local/libexec/personal-agents-enroll.mjs', 'Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist']) assert.ok(fs.statSync(path.join(expanded, file)).isFile(), file);
  for (const file of ['usr/local/libexec/personal-agents-enroll.sh', 'usr/local/libexec/personal-agents-enroll.mjs']) assert.equal(fs.statSync(path.join(expanded, file)).mode & 0o777, 0o755);
});

test('pkg version and output are bounded and malformed versions are not treated as semantic versions', () => {
  for (const value of ['.1.2', '1..2', '1', '1.2', '1.2.3.4', '0.1.0-test']) {
    const invalid = spawnSync('sh', [path.join(ROOT, 'build-package.sh'), '--payload-only', '--version', value], { encoding: 'utf8' });
    assert.equal(invalid.status, 2, value);
    assert.equal(invalid.stderr, 'version_invalid\n');
  }
});

test('plist and launch script contain enrollment, no installation scripts, embedded links or arbitrary commands', () => {
  const plist = fs.readFileSync(path.join(ROOT, 'payload/Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist'), 'utf8');
  if (process.platform === 'darwin') {
    const parsed = spawnSync('plutil', ['-convert', 'json', '-o', '-', path.join(ROOT, 'payload/Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist')], { encoding: 'utf8' });
    assert.equal(parsed.status, 0, parsed.stderr);
    const value = JSON.parse(parsed.stdout);
    assert.deepEqual(value.ProgramArguments, ['/usr/local/libexec/personal-agents-enroll.sh']);
    assert.equal(value.RunAtLoad, true);
    assert.equal(value.StartInterval, 900);
    assert.equal(value.ThrottleInterval, 60);
    assert.equal(value.Label, 'com.pingidentity.personal-agents-enroll');
  }
  assert.doesNotMatch(plist, /KeepAlive|WatchPaths|QueueDirectories|onboarding_url|token|credential/i);
  const script = fs.readFileSync(path.join(ROOT, 'payload/usr/local/libexec/personal-agents-enroll.sh'), 'utf8');
  assert.match(script, /^#!\/bin\/sh/);
  assert.doesNotMatch(script, /\bsource\b|\. \$|eval|curl|wget|launchctl|installer/);
  for (const name of fs.readdirSync(path.join(ROOT, 'payload'), { recursive: true })) {
    if (typeof name !== 'string' || !fs.statSync(path.join(ROOT, 'payload', name)).isFile()) continue;
    const text = fs.readFileSync(path.join(ROOT, 'payload', name), 'utf8');
    assert.doesNotMatch(text, /code=MOCK|onboarding\.lab\.example/, name);
  }
});

test('build refuses a symlinked output instead of writing elsewhere; payload-only is portable', () => {
  const outside = path.join(output, 'outside');
  fs.mkdirSync(outside);
  const link = path.join(output, 'linked-output');
  fs.symlinkSync(outside, link);
  const symlink = spawnSync('sh', [path.join(ROOT, 'build-package.sh'), '--output', link], { encoding: 'utf8' });
  assert.equal(symlink.status, 1);
  assert.match(symlink.stderr, /output_already_exists/);
  assert.deepEqual(fs.readdirSync(outside), []);
  const portable = path.join(output, 'portable');
  const payload = spawnSync('sh', [path.join(ROOT, 'build-package.sh'), '--output', portable, '--payload-only'], { encoding: 'utf8' });
  assert.equal(payload.status, 0, payload.stderr);
  assert.match(payload.stdout, /payload=/);
  for (const file of ['payload/usr/local/libexec/personal-agents-enroll.sh', 'payload/usr/local/libexec/personal-agents-enroll.mjs', 'payload/Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist', 'VERSION']) {
    assert.ok(fs.statSync(path.join(portable, file)).isFile(), file);
  }
  assert.equal(fs.readFileSync(path.join(portable, 'payload/usr/local/libexec/personal-agents-enroll.mjs'), 'utf8').includes('enroll'), true, 'the enroll payload is the real script');
});
