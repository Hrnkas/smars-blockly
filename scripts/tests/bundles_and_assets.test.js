'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { execFileSync, spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForServer(baseUrl, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/ports`);
      if (res.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server at ${baseUrl} did not start within ${timeoutMs}ms`);
}

describe('Layer 2: Bundles, Assets & Server API', () => {
  let serverProc = null;
  let baseUrl = '';

  before(async () => {
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    serverProc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port) },
      stdio: 'ignore',
      windowsHide: true
    });
    await waitForServer(baseUrl);
  });

  after(() => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill();
    }
  });

  it('TC-A-01: all new and modified JS files pass node --check', () => {
    const smarsDir = path.join(ROOT, 'core', 'SMARS');
    const smarsFiles = fs.readdirSync(smarsDir)
      .filter((f) => f.endsWith('.js'))
      .map((f) => path.join(smarsDir, f));

    const extraFiles = [
      'blocks/smars.js',
      'generators/arduino/smars.js',
      'lang/code.js',
      'lang/smars_de_overrides.js',
      'core/BlocklyArduino/blockly@rduino_core_web.js',
      'core/BlocklyArduino/blockly@rduino_local_upload.js',
      'server.js',
      'scripts/build-examples-bundle.js',
      'core/BlocklyArduino/toolbox_bundle.js',
      'core/BlocklyArduino/examples_bundle.js',
      'core/BlocklyArduino/examples_xml_bundle.js'
    ].map((rel) => path.join(ROOT, rel));

    const allFiles = [...smarsFiles, ...extraFiles];
    assert.ok(allFiles.length >= 16, `Expected >= 16 files, got ${allFiles.length}`);
    for (const file of allFiles) {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    }
  });

  it('TC-A-02: all 11 icon SVGs and 5 mascot SVGs exist and contain valid SVG markup', () => {
    const icons = [
      'forward', 'backward', 'left', 'right', 'stop', 'wait',
      'sensor', 'start', 'repeat', 'robot', 'invert'
    ];
    for (const name of icons) {
      const full = path.join(ROOT, 'media', 'smars', 'icons', `${name}.svg`);
      assert.ok(fs.existsSync(full), `Missing icon SVG: ${name}.svg`);
      const text = fs.readFileSync(full, 'utf8');
      assert.match(text, /<svg[\s\S]*<\/svg>/i, `Invalid SVG markup: ${name}.svg`);
    }

    const mascots = ['idle', 'happy', 'thinking', 'celebrate', 'sad-plug'];
    for (const name of mascots) {
      const full = path.join(ROOT, 'media', 'smars', 'mascot', `${name}.svg`);
      assert.ok(fs.existsSync(full), `Missing mascot SVG: ${name}.svg`);
      const text = fs.readFileSync(full, 'utf8');
      assert.match(text, /<svg[\s\S]*<\/svg>/i, `Invalid SVG markup: ${name}.svg`);
    }
  });

  it('TC-A-03: SMARS toolbox XMLs exist and are synced in toolbox_bundle.js', () => {
    const bundleText = fs.readFileSync(
      path.join(ROOT, 'core', 'BlocklyArduino', 'toolbox_bundle.js'),
      'utf8'
    );
    for (const tb of ['toolbox_smars_1', 'toolbox_smars_2', 'toolbox_smars_3']) {
      const xmlPath = path.join(ROOT, 'toolbox', `${tb}.xml`);
      assert.ok(fs.existsSync(xmlPath), `Missing toolbox file: ${tb}.xml`);
      const xml = fs.readFileSync(xmlPath, 'utf8');
      assert.match(xml, /id="defaultCategories"/, `${tb}.xml missing defaultCategories`);
      assert.ok(
        bundleText.includes(`window.BlocklyDuinoToolboxes["${tb}"]`),
        `toolbox_bundle.js missing key ${tb}`
      );
    }
  });

  it('TC-A-04: missions.json references valid files and matches offline bundles', () => {
    const missionsPath = path.join(ROOT, 'examples', 'smars', 'missions.json');
    const missions = JSON.parse(fs.readFileSync(missionsPath, 'utf8'));
    assert.equal(missions.length, 6, 'Expected 6 guided missions');

    const examplesBundle = fs.readFileSync(
      path.join(ROOT, 'core', 'BlocklyArduino', 'examples_bundle.js'),
      'utf8'
    );
    const xmlBundle = fs.readFileSync(
      path.join(ROOT, 'core', 'BlocklyArduino', 'examples_xml_bundle.js'),
      'utf8'
    );
    assert.ok(examplesBundle.includes('window.SmarsMissions ='), 'examples_bundle.js missing SmarsMissions');

    for (const m of missions) {
      assert.ok(m.id && m.title && m.goal && m.level >= 1 && m.level <= 3);

      const startKey = m.start_xml.replace(/^\.\//, '');
      const solKey = m.solution_xml.replace(/^\.\//, '');
      const imgRel = m.image.replace(/^\.\//, '');

      assert.ok(fs.existsSync(path.join(ROOT, 'examples', startKey)), `Missing start XML: ${startKey}`);
      assert.ok(fs.existsSync(path.join(ROOT, 'examples', solKey)), `Missing solution XML: ${solKey}`);
      assert.ok(fs.existsSync(path.join(ROOT, imgRel)), `Missing mission image: ${imgRel}`);

      assert.ok(xmlBundle.includes(`"${startKey}"`), `examples_xml_bundle.js missing ${startKey}`);
      assert.ok(xmlBundle.includes(`"${solKey}"`), `examples_xml_bundle.js missing ${solKey}`);
    }
  });

  it('TC-A-05: static HTTP endpoints return 200 and .otf serves font/otf MIME', async () => {
    const urls = [
      '/',
      '/css/smars_kids.css',
      '/lang/smars_de_overrides.js',
      '/core/SMARS/smars_fieldnumber_comma.js',
      '/core/SMARS/smars_robot_config.js',
      '/core/SMARS/smars_error_messages.js',
      '/core/SMARS/smars_simulator_engine.js',
      '/core/SMARS/smars_kids_mode.js',
      '/core/SMARS/smars_upload_ui.js',
      '/core/SMARS/smars_missions.js',
      '/core/SMARS/smars_simulator.js',
      '/media/smars/icons/forward.svg',
      '/media/smars/mascot/idle.svg',
      '/media/smars/mascot/celebrate.svg',
      '/examples/smars/missions.json',
      '/examples/smars/img/das_quadrat.svg',
      '/toolbox/toolbox_smars_1.xml',
      '/toolbox/toolbox_smars_2.xml',
      '/toolbox/toolbox_smars_3.xml'
    ];
    for (const u of urls) {
      const res = await fetch(`${baseUrl}${u}`);
      assert.equal(res.status, 200, `Expected 200 for ${u}, got ${res.status}`);
    }

    const fontRes = await fetch(`${baseUrl}/fonts/OpenDyslexic-Regular.otf`);
    assert.equal(fontRes.status, 200);
    assert.match(fontRes.headers.get('content-type') || '', /font\/otf/i);
  });

  it('TC-A-06: server blocks path traversal attempts', async () => {
    const rawGet = (rawPath) => new Promise((resolve, reject) => {
      const u = new URL(baseUrl);
      const req = http.request({ hostname: u.hostname, port: u.port, path: rawPath, method: 'GET' }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.end();
    });

    const s1 = await rawGet('/..%2F..%2Fpackage.json');
    assert.ok(s1 === 403 || s1 === 404, `Unexpected traversal status for encoded path: ${s1}`);
    const s2 = await rawGet('/..%2F..%2FWindows%2Fwin.ini');
    assert.ok(s2 === 403 || s2 === 404, `Unexpected traversal status for encoded outside path: ${s2}`);
    const s3 = await rawGet('/../nonexistent_outside_file.txt');
    assert.ok(s3 === 403 || s3 === 404, `Unexpected traversal status for raw outside path: ${s3}`);
  });

  it('TC-A-07: /api/ports returns array and /api/upload rejects no_com with NO_PORT', async () => {
    const portsRes = await fetch(`${baseUrl}/api/ports`);
    assert.equal(portsRes.status, 200);
    const portsJson = await portsRes.json();
    assert.ok(Array.isArray(portsJson.ports), 'ports must be an array');

    const upRes = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'void setup(){} void loop(){}', port: 'no_com' })
    });
    assert.equal(upRes.status, 400);
    const upJson = await upRes.json();
    assert.equal(upJson.ok, false);
    assert.equal(upJson.errorCode, 'NO_PORT');
  });

  it('TC-A-08: /api/compile validates empty code, fails broken C++, succeeds valid SMARS sketch', async () => {
    const emptyRes = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '   ' })
    });
    assert.equal(emptyRes.status, 400);

    const badRes = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'void setup() { int x = ; } void loop() {}', fqbn: 'arduino:avr:uno' })
    });
    assert.equal(badRes.status, 200);
    const badJson = await badRes.json();
    assert.equal(badJson.ok, false);

    const goodCode = [
      '#include "AFMotor_R4.h"',
      'AF_DCMotor motorLeft(1);',
      'AF_DCMotor motorRight(2);',
      'void setup() { motorLeft.setSpeed(200); motorRight.setSpeed(200); }',
      'void loop() { motorLeft.run(RELEASE); motorRight.run(RELEASE); }'
    ].join('\n');
    const goodRes = await fetch(`${baseUrl}/api/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: goodCode, fqbn: 'arduino:avr:uno' })
    });
    assert.equal(goodRes.status, 200);
    const goodJson = await goodRes.json();
    assert.equal(goodJson.ok, true, `Expected compile OK, got: ${goodJson.output}`);
  });
});
