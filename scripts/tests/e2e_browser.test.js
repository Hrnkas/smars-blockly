'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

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

function findBrowserExe() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.exceptions = [];
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const desc = msg.params?.exceptionDetails?.exception?.description
          || msg.params?.exceptionDetails?.text
          || 'Unknown exception';
        this.exceptions.push(desc);
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval error'
      );
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(fnExpr, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await this.evalJs(`Boolean(${fnExpr})`);
      if (ok) return;
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error(`Timed out waiting for: ${fnExpr}`);
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"');
    await this.waitFor('window.BlocklyDuino && BlocklyDuino.workspace && Blockly.Blocks && Blockly.Blocks.base_setup_loop', 20000);
    await new Promise((r) => setTimeout(r, 450));
  }

  close() {
    try { this.ws.close(); } catch (_) {}
  }
}

describe('Layer 3: Headless Chrome E2E UI Tests', { timeout: 180000 }, () => {
  let serverProc = null;
  let browserProc = null;
  let userDataDir = '';
  let baseUrl = '';
  let cdp = null;

  before(async () => {
    const exe = findBrowserExe();
    assert.ok(exe, 'Chrome or Edge executable not found for E2E tests');

    const serverPort = await getFreePort();
    const cdpPort = await getFreePort();
    baseUrl = `http://127.0.0.1:${serverPort}`;

    serverProc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(serverPort) },
      stdio: 'ignore',
      windowsHide: true
    });
    await waitForHttp(`${baseUrl}/api/ports`);

    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smars-e2e-'));
    browserProc = spawn(exe, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1440,900',
      'about:blank'
    ], {
      stdio: 'ignore',
      windowsHide: true
    });

    const listRes = await waitForHttp(`http://127.0.0.1:${cdpPort}/json/list`, 15000);
    const targets = await listRes.json();
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    assert.ok(pageTarget, 'No CDP page target found');

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.navigate(`${baseUrl}/`);
  });

  after(() => {
    if (cdp) cdp.close();
    if (browserProc && !browserProc.killed) browserProc.kill();
    if (serverProc && !serverProc.killed) serverProc.kill();
    if (userDataDir) {
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
    }
  });

  it('TC-E2E-01: fresh load opens in German Kids Mode with default Beim Start block', async () => {
    const state = await cdp.evalJs(`(() => {
      const hidden = (sel) => {
        const el = document.querySelector(sel);
        return !el || getComputedStyle(el).display === 'none';
      };
      const topBlocks = BlocklyDuino.workspace.getTopBlocks(false).map(b => b.type);
      return {
        kidsMode: document.body.classList.contains('kids-mode'),
        lang: Code.LANG,
        kidsHeaderVisible: getComputedStyle(document.getElementById('kids_header')).display !== 'none',
        menuHidden: hidden('#menuPanel'),
        deleteHidden: hidden('#btn_delete'),
        paypalHidden: hidden('#div_paypal'),
        topBlocks,
        setupLabel: Blockly.Msg.ARDUINO_BASE_SETUP,
        loopLabel: Blockly.Msg.ARDUINO_BASE_LOOP,
        hasMascot: Boolean(document.getElementById('kids_mascot_img')),
        hasSendBtn: Boolean(document.getElementById('kids_btn_send')),
        hasSimBtn: Boolean(document.getElementById('kids_btn_sim'))
      };
    })()`);

    assert.equal(state.kidsMode, true);
    assert.equal(state.lang, 'de');
    assert.equal(state.kidsHeaderVisible, true);
    assert.equal(state.menuHidden, true);
    assert.equal(state.deleteHidden, true);
    assert.equal(state.paypalHidden, true);
    assert.ok(state.topBlocks.includes('base_setup_loop'), `Expected base_setup_loop, got ${state.topBlocks}`);
    assert.equal(state.setupLabel, 'Beim Start');
    assert.equal(state.loopLabel, 'Immer wiederholen');
    assert.equal(state.hasMascot, true);
    assert.equal(state.hasSendBtn, true);
    assert.equal(state.hasSimBtn, true);
  });

  it('TC-E2E-02: Level 1 toolbox shows Fahren with single-line icon blocks and no duplicate CAT_SMARS', async () => {
    const info = await cdp.evalJs(`(() => {
      const cats = Array.from(document.querySelectorAll('#toolbox category')).map(c => c.getAttribute('id'));
      const ws = BlocklyDuino.workspace;
      const types = ['smars_forward', 'smars_backward', 'smars_left', 'smars_right', 'smars_wait', 'smars_stop'];
      const results = {};
      for (const t of types) {
        const b = ws.newBlock(t);
        b.initSvg();
        const hasIcon = b.inputList.some(inp =>
          (inp.fieldRow || []).some(f => f instanceof Blockly.FieldImage)
        );
        results[t] = { inline: b.getInputsInline(), hasIcon };
        b.dispose();
      }
      return { cats, results };
    })()`);

    assert.deepEqual(info.cats, ['CAT_SMARS_DRIVE']);
    for (const [type, r] of Object.entries(info.results)) {
      assert.equal(r.inline, true, `${type} should be inline`);
      assert.equal(r.hasIcon, true, `${type} should have a FieldImage icon`);
    }
  });

  it('TC-E2E-03: progressive level pills switch cleanly to Entdecker and Profi', async () => {
    const level2Cats = await cdp.evalJs(`(() => {
      document.querySelector('.kids-level-btn[data-toolbox="toolbox_smars_2"]').click();
      return Array.from(document.querySelectorAll('#toolbox category')).map(c => c.getAttribute('name'));
    })()`);
    assert.deepEqual(level2Cats, ['Fahren', 'Sensor', 'Wiederholen & Wenn', 'Zahlen']);

    const level3Cats = await cdp.evalJs(`(() => {
      document.querySelector('.kids-level-btn[data-toolbox="toolbox_smars_3"]').click();
      return Array.from(document.querySelectorAll('#toolbox category')).map(c => c.getAttribute('name'));
    })()`);
    assert.deepEqual(level3Cats, [
      'Fahren', 'Sensor', 'Wiederholen & Wenn', 'Zahlen', 'Speicher', 'Eigene Blöcke', 'Roboter-Setup'
    ]);
  });

  it('TC-E2E-04: typing German decimal comma 0,5 resolves to 0.5 in Blockly FieldNumber', async () => {
    const res = await cdp.evalJs(`(() => {
      BlocklyDuino.workspace.clear();
      const xml = Blockly.Xml.textToDom(
        '<xml><block type="smars_forward"><value name="SECONDS"><shadow type="math_number"><field name="NUM">1</field></shadow></value></block></xml>'
      );
      Blockly.Xml.domToWorkspace(xml, BlocklyDuino.workspace);
      const fw = BlocklyDuino.workspace.getAllBlocks().find(b => b.type === 'smars_forward');
      const numBlock = fw.getInputTargetBlock('SECONDS');
      const field = numBlock.getField('NUM');
      const validated = field.callValidator('0,5');
      field.setValue(validated);
      const code = Blockly.Arduino.workspaceToCode(BlocklyDuino.workspace);
      return { validated, value: field.getValue(), code };
    })()`);

    assert.equal(res.validated, '0.5');
    assert.equal(res.value, '0.5');
    assert.match(res.code, /forward\(\(int\)\(0\.5 \* 1000\)\);/);
  });

  it('TC-E2E-05: Mein Roboter modal updates trim slider, OpenDyslexic font, and generated C++', async () => {
    const res = await cdp.evalJs(`(async () => {
      document.getElementById('kids_btn_robot_cfg').click();
      await new Promise(r => setTimeout(r, 250));
      const slider = document.getElementById('smars_cfg_slider');
      slider.value = '20';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('smars_cfg_dyslexic').checked = true;
      document.getElementById('smars_cfg_save').click();
      await new Promise(r => setTimeout(r, 200));

      const cfg = SmarsRobotConfig.load();
      const code = Blockly.Arduino.workspaceToCode(BlocklyDuino.workspace);
      const hasDyslexic = document.body.classList.contains('smars-dyslexic');

      // Reset dyslexic off for cleanliness
      return { cfg, hasDyslexic, code };
    })()`);

    assert.equal(res.cfg.trimL, -20);
    assert.equal(res.cfg.trimR, 0);
    assert.equal(res.cfg.dyslexicFont, true);
    assert.equal(res.hasDyslexic, true);
    assert.match(res.code, /AF_DCMotor motorLeft\(4\);/);
    assert.match(res.code, /AF_DCMotor motorRight\(2\);/);
    assert.match(res.code, /bool smarsInverted = false;/);
    assert.match(res.code, /motorLeft\.run\(smarsInverted \? FORWARD : BACKWARD\);/);
    assert.match(res.code, /int smarsTrimLeft = -20;/);
    assert.match(res.code, /int smarsTrimRight = 0;/);
  });

  it('TC-E2E-06: legacy smars_setup_motors block overrides Mein Roboter defaults', async () => {
    const code = await cdp.evalJs(`(() => {
      BlocklyDuino.workspace.clear();
      const xml = Blockly.Xml.textToDom(
        '<xml><block type="base_setup_loop"><statement name="DO">' +
        '<block type="smars_setup_motors">' +
        '<field name="MOTOR_L">1</field><field name="MOTOR_R">3</field>' +
        '<field name="TRIM_L">5</field><field name="TRIM_R">-3</field>' +
        '<field name="INVERT_DIR">TRUE</field></block>' +
        '</statement></block></xml>'
      );
      Blockly.Xml.domToWorkspace(xml, BlocklyDuino.workspace);
      return Blockly.Arduino.workspaceToCode(BlocklyDuino.workspace);
    })()`);

    assert.match(code, /AF_DCMotor motorLeft\(1\);/);
    assert.match(code, /AF_DCMotor motorRight\(3\);/);
    assert.match(code, /int smarsTrimLeft = 5;/);
    assert.match(code, /int smarsTrimRight = -3;/);
    assert.match(code, /bool smarsInverted = true;/);
  });

  it('TC-E2E-07: Ctrl+Shift+L toggles Lehrer-Modus and return button restores Kids Mode', async () => {
    const res = await cdp.evalJs(`(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'L', ctrlKey: true, shiftKey: true, bubbles: true }));
      const inTeacher = !document.body.classList.contains('kids-mode');
      const menuVisible = getComputedStyle(document.getElementById('menuPanel')).display !== 'none';
      const backBtnVisible = getComputedStyle(document.getElementById('btn_back_to_kids')).display !== 'none';

      document.getElementById('btn_back_to_kids').click();
      const backInKids = document.body.classList.contains('kids-mode');
      const menuHiddenAgain = getComputedStyle(document.getElementById('menuPanel')).display === 'none';

      return { inTeacher, menuVisible, backBtnVisible, backInKids, menuHiddenAgain };
    })()`);

    assert.equal(res.inTeacher, true);
    assert.equal(res.menuVisible, true);
    assert.equal(res.backBtnVisible, true);
    assert.equal(res.backInKids, true);
    assert.equal(res.menuHiddenAgain, true);
  });

  it('TC-E2E-08: Aufgaben modal renders all 6 mission cards and persists completion badge', async () => {
    const res = await cdp.evalJs(`(async () => {
      SmarsMissionsUI.markCompleted('erste_fahrt');
      document.getElementById('kids_btn_missions').click();
      await new Promise(r => setTimeout(r, 300));
      const cards = Array.from(document.querySelectorAll('.smars-mission-card'));
      const titles = cards.map(c => c.querySelector('.smars-mission-title').textContent);
      const firstCompleted = cards[0].classList.contains('completed') &&
        Boolean(cards[0].querySelector('.smars-mission-badge'));
      const imgsLoaded = cards.every(c => {
        const img = c.querySelector('.smars-mission-img');
        return img && img.complete && img.naturalWidth > 0;
      });
      jQuery('#smarsMissionsModal').modal('hide');
      await new Promise(r => setTimeout(r, 200));
      return { count: cards.length, titles, firstCompleted, imgsLoaded };
    })()`);

    assert.equal(res.count, 6);
    assert.equal(res.firstCompleted, true);
    assert.equal(res.imgsLoaded, true);
  });

  it('TC-E2E-09: Probelauf simulator draws square path and stops before mission wall', async () => {
    const res = await cdp.evalJs(`(async () => {
      SmarsRobotConfig.save({ trimL: 0, trimR: 0, inverted: false, dyslexicFont: false });

      // 1) Square mission
      const sqXml = window.BlocklyDuinoExampleXmls['smars/das_quadrat_loesung.xml'];
      BlocklyDuino.workspace.clear();
      Blockly.Xml.domToWorkspace(Blockly.Xml.textToDom(sqXml), BlocklyDuino.workspace);
      SmarsSimulator.setObstacles([]);
      SmarsSimulator.open();
      await new Promise(r => setTimeout(r, 150));
      const sqSim = SmarsSimulator.getLastResult();
      const canvas = document.getElementById('smars_sim_canvas');
      const canvasW = canvas ? canvas.width : 0;

      // 2) Stop before wall mission
      const wallXml = window.BlocklyDuinoExampleXmls['smars/stopp_vor_wand_loesung.xml'];
      BlocklyDuino.workspace.clear();
      Blockly.Xml.domToWorkspace(Blockly.Xml.textToDom(wallXml), BlocklyDuino.workspace);
      SmarsSimulator.setObstacles([{ x1: -0.9, y1: -1.6, x2: 0.9, y2: -1.6 }]);
      SmarsSimulator.reset();
      const wallSim = SmarsSimulator.getLastResult();

      SmarsSimulator.close();
      return {
        canvasW,
        sqSteps: sqSim.steps.length,
        sqX: sqSim.finalPose.x,
        sqY: sqSim.finalPose.y,
        wallLoopTruncated: wallSim.loopTruncated,
        wallTypes: wallSim.steps.map(s => s.type)
      };
    })()`);

    assert.ok(res.canvasW > 100, `Expected visible canvas, got width=${res.canvasW}`);
    assert.equal(res.sqSteps, 8);
    assert.ok(Math.abs(res.sqX) < 1e-5, `Square X=${res.sqX}`);
    assert.ok(Math.abs(res.sqY) < 1e-5, `Square Y=${res.sqY}`);
    assert.equal(res.wallLoopTruncated, true);
    assert.ok(res.wallTypes.includes('smars_stop'), `Expected stop in ${res.wallTypes}`);
  });

  it('TC-E2E-10: </> code view button toggles Arduino code pane cleanly', async () => {
    const res = await cdp.evalJs(`(async () => {
      const btn = document.getElementById('kids_btn_code');
      btn.click();
      await new Promise(r => setTimeout(r, 200));
      const codeActive = document.getElementById('content_arduino').classList.contains('active');
      const codeText = document.getElementById('pre_arduino').textContent;
      btn.click();
      await new Promise(r => setTimeout(r, 200));
      const blocksActive = document.getElementById('content_blocks').classList.contains('active');
      return { codeActive, hasInclude: codeText.includes('AFMotor_R4.h'), blocksActive };
    })()`);

    assert.equal(res.codeActive, true);
    assert.equal(res.hasInclude, true);
    assert.equal(res.blocksActive, true);
  });

  it('TC-E2E-11: Upload overlay refreshes ports and shows friendly German error when no port is connected', async () => {
    const res = await cdp.evalJs(`(async () => {
      const p = SmarsUpload.refreshPorts(false);
      const isPromise = Boolean(p && typeof p.then === 'function');
      await p;

      const sel = document.getElementById('serialport_ide');
      sel.value = 'no_com';
      document.getElementById('kids_btn_send').click();

      // Wait until the port refresh settles and the overlay transitions from running to error
      const start = Date.now();
      const card = document.getElementById('smars_upload_card');
      while (Date.now() - start < 8000 && card.getAttribute('data-status') === 'running') {
        await new Promise(r => setTimeout(r, 80));
      }

      const overlay = document.getElementById('smars_upload_overlay');
      const title = document.getElementById('smars_upload_title').textContent;
      const isOpen = overlay.classList.contains('open');
      const status = card.getAttribute('data-status');
      const hasDetails = document.getElementById('smars_upload_details').style.display !== 'none';
      SmarsUploadUI.closeOverlay();
      return { isPromise, isOpen, status, title, hasDetails };
    })()`);

    assert.equal(res.isPromise, true);
    assert.equal(res.isOpen, true);
    assert.equal(res.status, 'error');
    assert.match(res.title, /finde deinen SMARS nicht/);
    assert.equal(res.hasDetails, true);
  });

  it('TC-E2E-11b: connection badge ignores non-USB COM ports and only reacts to real USB ports', async () => {
    const res = await cdp.evalJs(`(() => {
      const nonUsb = [
        { address: 'COM3', label: 'COM3', isUsb: false },
        { address: 'COM4', label: 'COM4', isUsb: false },
        { address: 'COM5', label: 'COM5', isUsb: false },
        { address: 'COM6', label: 'COM6', isUsb: false }
      ];
      const oneUsb = [...nonUsb, { address: 'COM7', label: 'COM7 (Arduino Uno)', isUsb: true }];
      const twoUsb = [...oneUsb, { address: 'COM8', label: 'COM8 (USB)', isUsb: true }];

      const s0 = SmarsUpload.classifyStatus(nonUsb);
      const s1 = SmarsUpload.classifyStatus(oneUsb);
      const s2 = SmarsUpload.classifyStatus(twoUsb);

      // Verify badge UI with 0 USB ports
      SmarsUploadUI.updateBadge({ status: s0, ports: nonUsb, usbPorts: [], selectedPort: 'no_com' });
      const text0 = document.getElementById('kids_conn_badge').textContent;
      const selVis0 = document.getElementById('kids_port_select').classList.contains('visible');

      // Verify badge UI with 1 USB port
      SmarsUploadUI.updateBadge({ status: s1, ports: oneUsb, usbPorts: [oneUsb[4]], selectedPort: 'COM7' });
      const text1 = document.getElementById('kids_conn_badge').textContent;
      const selVis1 = document.getElementById('kids_port_select').classList.contains('visible');

      // Verify badge UI with 2 USB ports only populates USB ports
      SmarsUploadUI.updateBadge({ status: s2, ports: twoUsb, usbPorts: [oneUsb[4], twoUsb[5]], selectedPort: 'COM7' });
      const text2 = document.getElementById('kids_conn_badge').textContent;
      const selVis2 = document.getElementById('kids_port_select').classList.contains('visible');
      const selOpts2 = Array.from(document.getElementById('kids_port_select').options).map(o => o.value);

      return { s0, s1, s2, text0, selVis0, text1, selVis1, text2, selVis2, selOpts2 };
    })()`);

    assert.equal(res.s0, 'disconnected');
    assert.equal(res.s1, 'connected');
    assert.equal(res.s2, 'multiple');
    assert.match(res.text0, /SMARS anschließen/);
    assert.equal(res.selVis0, false);
    assert.match(res.text1, /SMARS verbunden/);
    assert.equal(res.selVis1, false);
    assert.match(res.text2, /Anschluss wählen/);
    assert.equal(res.selVis2, true);
    assert.deepEqual(res.selOpts2, ['COM7', 'COM8']);
  });

  it('TC-E2E-12: all 6 mission solution XMLs generate valid C++ and compile via arduino-cli', async () => {
    const missions = await cdp.evalJs('window.SmarsMissions');
    assert.equal(missions.length, 6);

    for (const m of missions) {
      const solKey = m.solution_xml.replace(/^\.\//, '');
      const code = await cdp.evalJs(`(() => {
        const xmlText = window.BlocklyDuinoExampleXmls[${JSON.stringify(solKey)}];
        BlocklyDuino.workspace.clear();
        Blockly.Xml.domToWorkspace(Blockly.Xml.textToDom(xmlText), BlocklyDuino.workspace);
        return Blockly.Arduino.workspaceToCode(BlocklyDuino.workspace);
      })()`);

      assert.ok(code && code.includes('AFMotor_R4.h'), `Mission ${m.id} missing AFMotor_R4.h`);
      const res = await fetch(`${baseUrl}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, fqbn: 'arduino:avr:uno' })
      });
      const json = await res.json();
      assert.equal(json.ok, true, `Mission ${m.id} failed to compile:\n${json.output}`);
    }

    assert.equal(cdp.exceptions.length, 0, `Uncaught browser exceptions:\n${cdp.exceptions.join('\n')}`);
  });
});
