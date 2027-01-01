/**
 * Local Web & Arduino CLI Bridge Server for SMARS Blockly@rduino
 * Zero external dependencies - uses built-in Node.js modules.
 *
 * Usage:
 *   node server.js
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const PORT = process.env.PORT || 3000;
const ROOT_DIR = __dirname;
const DEFAULT_FQBN = 'arduino:avr:uno';

function findArduinoCli() {
  const candidates = [
    process.env.ARDUINO_CLI_PATH,
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe')
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'arduino-cli';
}

const ARDUINO_CLI = findArduinoCli();

function runArduinoCli(args, timeoutMs = 120000) {
  return new Promise((resolve) => {
    execFile(
      ARDUINO_CLI,
      args,
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        const out = (stdout || '').toString();
        const err = (stderr || '').toString();
        resolve({
          ok: !error,
          exitCode: error && typeof error.code === 'number' ? error.code : (error ? 1 : 0),
          stdout: out,
          stderr: err,
          output: [out, err].filter(Boolean).join('\n').trim(),
          errorMessage: error ? error.message : null
        });
      }
    );
  });
}

async function listPorts() {
  const res = await runArduinoCli(['board', 'list', '--format', 'json'], 15000);
  const ports = [];

  if (res.ok && res.stdout) {
    try {
      const parsed = JSON.parse(res.stdout);
      const detected = Array.isArray(parsed)
        ? parsed
        : (parsed.detected_ports || []);

      for (const item of detected) {
        const p = item.port || {};
        const address = p.address || '';
        if (!address) continue;

        const boards = Array.isArray(item.matching_boards) ? item.matching_boards : [];
        const boardName = boards.length > 0 ? boards[0].name : '';
        const fqbn = boards.length > 0 ? boards[0].fqbn : '';
        const props = p.properties || {};
        const isUsb = Boolean(props.vid || props.pid || boardName);

        let label = address;
        if (boardName) {
          label = `${address} (${boardName})`;
        } else if (isUsb) {
          label = `${address} (USB)`;
        }

        ports.push({
          address,
          label,
          boardName,
          fqbn,
          isUsb,
          protocol: p.protocol || 'serial'
        });
      }
    } catch (e) {
      // Fallback handled below
    }
  }

  // Sort USB / matched Arduino boards first, then by COM port number
  ports.sort((a, b) => {
    if (a.isUsb !== b.isUsb) return a.isUsb ? -1 : 1;
    return a.address.localeCompare(b.address, undefined, { numeric: true });
  });

  return {
    ports,
    cliError: res.ok ? null : (res.output || res.errorMessage || 'arduino-cli board list failed')
  };
}

function writeTempSketch(code) {
  const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smars_blockly_'));
  const sketchDir = path.join(parentDir, 'smars_blockly_sketch');
  fs.mkdirSync(sketchDir, { recursive: true });
  const sketchFile = path.join(sketchDir, 'smars_blockly_sketch.ino');
  fs.writeFileSync(sketchFile, code, 'utf8');
  return { parentDir, sketchDir };
}

function cleanupTempSketch(parentDir) {
  if (!parentDir) return;
  try {
    fs.rmSync(parentDir, { recursive: true, force: true });
  } catch (e) {
    // Ignore cleanup failures
  }
}

function resolveFqbn(requestedFqbn) {
  if (!requestedFqbn || requestedFqbn === 'none' || requestedFqbn === 'undefined') {
    return DEFAULT_FQBN;
  }
  return requestedFqbn;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(payload));
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg'
};

function classifyUploadError(output) {
  const s = String(output || '');
  if (/AFMotor_R4\.h:\s*No such file|No such file or directory/i.test(s)) return 'MISSING_LIB';
  if (/Access is denied|Permission denied|busy|can't open device|Zugriff verweigert/i.test(s)) return 'PORT_BUSY';
  if (/not in sync|not responding|timeout|stk500|programmer is not responding/i.test(s)) return 'SYNC_TIMEOUT';
  if (/was not declared|expected|error:|invalid conversion/i.test(s)) return 'COMPILE_ERROR';
  return undefined;
}

const server = http.createServer(async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  try {
    if (pathname === '/api/ports' && req.method === 'GET') {
      const { ports, cliError } = await listPorts();
      sendJson(res, 200, { ok: !cliError, cli: ARDUINO_CLI, defaultFqbn: DEFAULT_FQBN, ports, cliError });
      return;
    }

    if (pathname === '/api/compile' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = body.code || '';
      if (!code.trim()) {
        sendJson(res, 400, { ok: false, output: 'Kein Arduino-Code zum Kompilieren vorhanden.' });
        return;
      }
      const fqbn = resolveFqbn(body.fqbn);
      const { parentDir, sketchDir } = writeTempSketch(code);
      try {
        const args = ['compile', '--fqbn', fqbn];
        if (body.verbose) args.push('--verbose');
        args.push(sketchDir);

        const result = await runArduinoCli(args, 120000);
        sendJson(res, 200, { ...result, fqbn });
      } finally {
        cleanupTempSketch(parentDir);
      }
      return;
    }

    if (pathname === '/api/upload' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = body.code || '';
      const port = body.port || '';
      if (!code.trim()) {
        sendJson(res, 400, { ok: false, output: 'Kein Arduino-Code zum Hochladen vorhanden.' });
        return;
      }
      if (!port || port === 'no_com') {
        sendJson(res, 400, { ok: false, errorCode: 'NO_PORT', output: 'Bitte zuerst einen COM-Port auswählen!' });
        return;
      }
      const fqbn = resolveFqbn(body.fqbn);
      const { parentDir, sketchDir } = writeTempSketch(code);
      try {
        const args = ['compile', '--upload', '-p', port, '--fqbn', fqbn];
        if (body.verbose) args.push('--verbose');
        args.push(sketchDir);

        const result = await runArduinoCli(args, 120000);
        const errorCode = result.ok ? undefined : classifyUploadError(result.output);
        sendJson(res, 200, { ...result, port, fqbn, errorCode });
      } finally {
        cleanupTempSketch(parentDir);
      }
      return;
    }

    // Serve static files
    let relPath = decodeURIComponent(pathname);
    if (relPath === '/') relPath = '/index.html';
    const safePath = path.normalize(path.join(ROOT_DIR, relPath));
    if (!safePath.startsWith(ROOT_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(safePath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*'
      });
      fs.createReadStream(safePath).pipe(res);
    });
  } catch (err) {
    sendJson(res, 500, {
      ok: false,
      output: err && err.message ? err.message : String(err)
    });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('====================================================');
  console.log(`SMARS Blockly@rduino Server läuft auf:`);
  console.log(`  http://localhost:${PORT}`);
  console.log(`Arduino CLI: ${ARDUINO_CLI}`);
  console.log(`Standard-Board: ${DEFAULT_FQBN} (Arduino Uno R3)`);
  console.log('====================================================');
});
