'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const BUNDLE_DIR = path.join(ROOT, 'build', 'arduino-bundle');
const hasBundle = fs.existsSync(path.join(BUNDLE_DIR, 'arduino-cli.exe')) &&
  fs.existsSync(path.join(BUNDLE_DIR, 'data', 'packages', 'arduino', 'hardware', 'avr'));

const { startServer, createServer } = require('../../server');

describe('Layer 3: Electron & Bundled Arduino Toolchain', () => {
  it('TC-E-01: server.js exports createServer/startServer and electron/main.js passes syntax check', () => {
    assert.equal(typeof createServer, 'function');
    assert.equal(typeof startServer, 'function');
    execFileSync(process.execPath, ['--check', path.join(ROOT, 'electron', 'main.js')], { stdio: 'pipe' });
    execFileSync(process.execPath, ['--check', path.join(ROOT, 'scripts', 'prepare-icon.js')], { stdio: 'pipe' });
    execFileSync(process.execPath, ['--check', path.join(ROOT, 'scripts', 'prepare-arduino-bundle.js')], { stdio: 'pipe' });
  });

  describe('Bundled toolchain isolation', { skip: !hasBundle ? 'build/arduino-bundle not staged yet (run npm run prepare:arduino)' : false }, () => {
    let serverHandle = null;
    let emptyEnvDir = '';
    const savedEnv = {};

    before(async () => {
      emptyEnvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smars_empty_env_'));
      savedEnv.LOCALAPPDATA = process.env.LOCALAPPDATA;
      savedEnv.USERPROFILE = process.env.USERPROFILE;
      savedEnv.ARDUINO_CLI_PATH = process.env.ARDUINO_CLI_PATH;

      process.env.LOCALAPPDATA = emptyEnvDir;
      process.env.USERPROFILE = emptyEnvDir;
      delete process.env.ARDUINO_CLI_PATH;

      serverHandle = await startServer({
        port: 0,
        host: '127.0.0.1',
        arduinoBundleDir: BUNDLE_DIR,
        quiet: true
      });
    });

    after(async () => {
      if (serverHandle) {
        await serverHandle.close();
      }
      if (savedEnv.LOCALAPPDATA === undefined) delete process.env.LOCALAPPDATA;
      else process.env.LOCALAPPDATA = savedEnv.LOCALAPPDATA;
      if (savedEnv.USERPROFILE === undefined) delete process.env.USERPROFILE;
      else process.env.USERPROFILE = savedEnv.USERPROFILE;
      if (savedEnv.ARDUINO_CLI_PATH === undefined) delete process.env.ARDUINO_CLI_PATH;
      else process.env.ARDUINO_CLI_PATH = savedEnv.ARDUINO_CLI_PATH;

      try { fs.rmSync(emptyEnvDir, { recursive: true, force: true }); } catch (_) {}
    });

    it('TC-E-02: /api/health reports ok and bundled=true', async () => {
      const res = await fetch(`${serverHandle.url}/api/health`);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.ok, true);
      assert.equal(json.bundled, true);
      assert.equal(json.defaultFqbn, 'arduino:avr:uno');
    });

    it('TC-E-03: /api/ports succeeds with bundled=true and isolated env', async () => {
      const res = await fetch(`${serverHandle.url}/api/ports`);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.ok, true, `Unexpected cliError: ${json.cliError}`);
      assert.equal(json.bundled, true);
      assert.ok(Array.isArray(json.ports));
    });

    it('TC-E-04: /api/compile compiles SMARS AFMotor_R4 sketch in complete isolation', async () => {
      const code = [
        '#include "AFMotor_R4.h"',
        'AF_DCMotor motorLeft(1);',
        'AF_DCMotor motorRight(2);',
        'void setup() { motorLeft.setSpeed(200); motorRight.setSpeed(200); }',
        'void loop() { motorLeft.run(RELEASE); motorRight.run(RELEASE); }'
      ].join('\n');

      const res = await fetch(`${serverHandle.url}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, fqbn: 'arduino:avr:uno' })
      });
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.ok, true, `Expected compile OK, got: ${json.output}`);
    });

    it('TC-E-05: /api/compile compiles Servo.h sketch in complete isolation', async () => {
      const code = [
        '#include <Servo.h>',
        'Servo arm;',
        'void setup() { arm.attach(9); arm.write(90); }',
        'void loop() {}'
      ].join('\n');

      const res = await fetch(`${serverHandle.url}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, fqbn: 'arduino:avr:uno' })
      });
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.ok, true, `Expected Servo compile OK, got: ${json.output}`);
    });
  });
});
