/**
 * Local Web & Arduino CLI Bridge Server for SMARS Blockly@rduino
 * Zero external dependencies - uses built-in Node.js modules.
 *
 * Usage:
 *   node server.js
 *   const { startServer } = require('./server');
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const DEFAULT_PORT = 3000;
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

function isValidArduinoBundle(dir) {
  if (!dir) return false;
  const cliPath = path.join(dir, 'arduino-cli.exe');
  const avrPath = path.join(dir, 'data', 'packages', 'arduino', 'hardware', 'avr');
  return fs.existsSync(cliPath) && fs.existsSync(avrPath);
}

function resolveArduinoBundle(explicitDir) {
  const candidates = [
    explicitDir,
    process.env.SMARS_ARDUINO_BUNDLE_DIR,
    process.resourcesPath ? path.join(process.resourcesPath, 'arduino') : null
  ].filter(Boolean);

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (isValidArduinoBundle(resolved)) {
      return resolved;
    }
  }
  return null;
}

function toYamlPath(p) {
  return path.resolve(p).replace(/\\/g, '/').replace(/"/g, '\\"');
}

function createBundledRuntime(bundleDir) {
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smars_arduino_cfg_'));
  const downloadsDir = path.join(runtimeDir, 'downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });

  const configPath = path.join(runtimeDir, 'arduino-cli.yaml');
  const yaml = [
    'directories:',
    '  builtin:',
    `    libraries: "${toYamlPath(path.join(bundleDir, 'data', 'libraries'))}"`,
    `  data: "${toYamlPath(path.join(bundleDir, 'data'))}"`,
    `  downloads: "${toYamlPath(downloadsDir)}"`,
    `  user: "${toYamlPath(path.join(bundleDir, 'user'))}"`,
    'updater:',
    '  enable_notification: false',
    ''
  ].join('\n');

  fs.writeFileSync(configPath, yaml, 'utf8');
  return { runtimeDir, configPath };
}

function cleanupDir(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    // Ignore cleanup failures
  }
}

function writeTempSketch(code) {
  const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smars_blockly_'));
  const sketchDir = path.join(parentDir, 'smars_blockly_sketch');
  const buildDir = path.join(parentDir, 'build');
  fs.mkdirSync(sketchDir, { recursive: true });
  fs.mkdirSync(buildDir, { recursive: true });
  const sketchFile = path.join(sketchDir, 'smars_blockly_sketch.ino');
  fs.writeFileSync(sketchFile, code, 'utf8');
  return { parentDir, sketchDir, buildDir };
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

function createServer(options = {}) {
  const resolvedRoot = path.resolve(options.rootDir || __dirname);
  const bundleDir = resolveArduinoBundle(options.arduinoBundleDir);
  const bundled = Boolean(bundleDir);
  const cliPath = bundled ? path.join(bundleDir, 'arduino-cli.exe') : findArduinoCli();
  const bundledRuntime = bundled ? createBundledRuntime(bundleDir) : null;

  function runArduinoCli(args, timeoutMs = 120000) {
    const finalArgs = bundledRuntime
      ? ['--config-file', bundledRuntime.configPath, '--no-color', ...args]
      : args;
    const execOptions = {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true
    };
    if (bundledRuntime) {
      execOptions.env = {
        ...process.env,
        ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false'
      };
    }

    return new Promise((resolve) => {
      execFile(cliPath, finalArgs, execOptions, (error, stdout, stderr) => {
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
      });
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
      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          bundled,
          cli: cliPath,
          defaultFqbn: DEFAULT_FQBN
        });
        return;
      }

      if (pathname === '/api/ports' && req.method === 'GET') {
        const { ports, cliError } = await listPorts();
        sendJson(res, 200, {
          ok: !cliError,
          bundled,
          cli: cliPath,
          defaultFqbn: DEFAULT_FQBN,
          ports,
          cliError
        });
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
        const { parentDir, sketchDir, buildDir } = writeTempSketch(code);
        try {
          const args = ['compile', '--fqbn', fqbn];
          if (bundled) args.push('--build-path', buildDir);
          if (body.verbose) args.push('--verbose');
          args.push(sketchDir);

          const result = await runArduinoCli(args, 120000);
          sendJson(res, 200, { ...result, fqbn });
        } finally {
          cleanupDir(parentDir);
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
        const { parentDir, sketchDir, buildDir } = writeTempSketch(code);
        try {
          const args = ['compile', '--upload', '-p', port, '--fqbn', fqbn];
          if (bundled) args.push('--build-path', buildDir);
          if (body.verbose) args.push('--verbose');
          args.push(sketchDir);

          const result = await runArduinoCli(args, 120000);
          const errorCode = result.ok ? undefined : classifyUploadError(result.output);
          sendJson(res, 200, { ...result, port, fqbn, errorCode });
        } finally {
          cleanupDir(parentDir);
        }
        return;
      }

      // Serve static files
      let relPath = decodeURIComponent(pathname);
      if (relPath === '/') relPath = '/index.html';
      const safePath = path.normalize(path.join(resolvedRoot, relPath));
      if (safePath !== resolvedRoot && !safePath.startsWith(resolvedRoot + path.sep)) {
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

  function cleanupRuntime() {
    if (bundledRuntime) {
      cleanupDir(bundledRuntime.runtimeDir);
    }
  }

  return {
    server,
    cli: cliPath,
    bundled,
    bundleDir,
    cleanupRuntime
  };
}

function startServer(options = {}) {
  const host = options.host || '127.0.0.1';
  const port = typeof options.port === 'number' ? options.port : DEFAULT_PORT;
  const quiet = Boolean(options.quiet);
  const instance = createServer(options);

  return new Promise((resolve, reject) => {
    const onError = (err) => {
      instance.cleanupRuntime();
      reject(err);
    };

    instance.server.once('error', onError);
    instance.server.listen(port, host, () => {
      instance.server.removeListener('error', onError);
      const addr = instance.server.address();
      const actualPort = addr && typeof addr === 'object' ? addr.port : port;
      const url = `http://${host}:${actualPort}`;

      if (!quiet) {
        console.log('====================================================');
        console.log(`SMARS Blockly@rduino Server läuft auf:`);
        console.log(`  http://localhost:${actualPort}`);
        console.log(`Arduino CLI: ${instance.cli}${instance.bundled ? ' (bundled)' : ''}`);
        console.log(`Standard-Board: ${DEFAULT_FQBN} (Arduino Uno R3)`);
        console.log('====================================================');
      }

      let closed = false;
      function close() {
        if (closed) return Promise.resolve();
        closed = true;
        return new Promise((resClose) => {
          instance.server.close(() => {
            instance.cleanupRuntime();
            resClose();
          });
        });
      }

      resolve({
        server: instance.server,
        port: actualPort,
        host,
        url,
        cli: instance.cli,
        bundled: instance.bundled,
        close
      });
    });
  });
}

if (require.main === module) {
  const envPort = process.env.PORT !== undefined && process.env.PORT !== ''
    ? Number(process.env.PORT)
    : DEFAULT_PORT;
  startServer({ port: Number.isFinite(envPort) ? envPort : DEFAULT_PORT }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  createServer,
  startServer,
  resolveArduinoBundle,
  findArduinoCli,
  classifyUploadError
};
