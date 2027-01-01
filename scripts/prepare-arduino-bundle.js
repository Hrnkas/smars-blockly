/**
 * Stages a self-contained Arduino CLI + AVR (Uno) + AFMotor_R4 toolchain bundle
 * in build/arduino-bundle/ so the packaged Electron app needs zero pre-installs.
 *
 * Env overrides:
 *   ARDUINO_CLI_PATH
 *   ARDUINO15_DIR
 *   ARDUINO_LIBS_DIR
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const BUNDLE_DIR = path.join(ROOT_DIR, 'build', 'arduino-bundle');
const SKIP_EXISTING = process.argv.includes('--skip-existing');

function findArduinoCli() {
  const candidates = [
    process.env.ARDUINO_CLI_PATH,
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe')
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }

  try {
    const out = execFileSync('where', ['arduino-cli'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const first = out.split(/\r?\n/)[0];
    if (first && fs.existsSync(first)) return first;
  } catch (_) {}

  return null;
}

function findArduino15Dir() {
  const candidates = [
    process.env.ARDUINO15_DIR,
    path.join(process.env.LOCALAPPDATA || '', 'Arduino15')
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'packages', 'arduino', 'hardware', 'avr'))) {
      return c;
    }
  }
  return null;
}

function findAFMotorR4Lib() {
  const searchRoots = [
    process.env.ARDUINO_LIBS_DIR,
    path.join(process.env.USERPROFILE || '', 'Documents', 'Arduino', 'libraries'),
    path.join(process.env.USERPROFILE || '', 'OneDrive', 'Documents', 'Arduino', 'libraries')
  ].filter(Boolean);

  for (const root of searchRoots) {
    if (!fs.existsSync(root)) continue;
    if (fs.existsSync(path.join(root, 'AFMotor_R4.h'))) {
      return root;
    }
    const preferred = path.join(root, 'Adafruit_Motor_Shield_R4_Compatible');
    if (fs.existsSync(path.join(preferred, 'AFMotor_R4.h'))) {
      return preferred;
    }
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(root, entry.name);
      if (fs.existsSync(path.join(candidate, 'AFMotor_R4.h'))) {
        return candidate;
      }
    }
  }
  return null;
}

function findFileRecursive(dir, targetName) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, targetName);
      if (found) return found;
    }
  }
  return null;
}

function copyFiltered(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, {
    recursive: true,
    filter: (sourcePath) => path.basename(sourcePath) !== '.git'
  });
}

function getDirSizeBytes(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += getDirSizeBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

function verifyBundle(bundleDir) {
  const checks = [
    { label: 'arduino-cli.exe', found: fs.existsSync(path.join(bundleDir, 'arduino-cli.exe')) },
    { label: 'avr-gcc.exe', found: Boolean(findFileRecursive(path.join(bundleDir, 'data', 'packages', 'arduino', 'tools', 'avr-gcc'), 'avr-gcc.exe')) },
    { label: 'avrdude.exe', found: Boolean(findFileRecursive(path.join(bundleDir, 'data', 'packages', 'arduino', 'tools', 'avrdude'), 'avrdude.exe')) },
    { label: 'ctags.exe', found: Boolean(findFileRecursive(path.join(bundleDir, 'data', 'packages', 'builtin', 'tools', 'ctags'), 'ctags.exe')) },
    { label: 'serial-discovery.exe', found: Boolean(findFileRecursive(path.join(bundleDir, 'data', 'packages', 'builtin', 'tools', 'serial-discovery'), 'serial-discovery.exe')) },
    { label: 'mdns-discovery.exe', found: Boolean(findFileRecursive(path.join(bundleDir, 'data', 'packages', 'builtin', 'tools', 'mdns-discovery'), 'mdns-discovery.exe')) },
    { label: 'AFMotor_R4.h', found: Boolean(findFileRecursive(path.join(bundleDir, 'user', 'libraries'), 'AFMotor_R4.h')) },
    { label: 'data/inventory.yaml', found: fs.existsSync(path.join(bundleDir, 'data', 'inventory.yaml')) }
  ];

  const missing = checks.filter((c) => !c.found).map((c) => c.label);
  if (missing.length > 0) {
    throw new Error(`Bundle verification failed. Missing: ${missing.join(', ')}`);
  }
}

function main() {
  if (SKIP_EXISTING && fs.existsSync(BUNDLE_DIR)) {
    try {
      verifyBundle(BUNDLE_DIR);
      const mb = (getDirSizeBytes(BUNDLE_DIR) / (1024 * 1024)).toFixed(2);
      console.log(`Using existing Arduino bundle at ${BUNDLE_DIR} (${mb} MB)`);
      return;
    } catch (_) {
      console.log('Existing Arduino bundle incomplete, rebuilding...');
    }
  }

  const cliSrc = findArduinoCli();
  if (!cliSrc) {
    throw new Error('arduino-cli.exe not found. Install Arduino IDE 2.x or set ARDUINO_CLI_PATH.');
  }

  const arduino15Dir = findArduino15Dir();
  if (!arduino15Dir) {
    throw new Error('Arduino15 directory with arduino:avr core not found. Install "Arduino AVR Boards" in Arduino IDE or set ARDUINO15_DIR.');
  }

  const afMotorSrc = findAFMotorR4Lib();
  if (!afMotorSrc) {
    throw new Error('AFMotor_R4.h library not found in Documents/Arduino/libraries. Install "Adafruit Motor Shield R4 Compatible" or set ARDUINO_LIBS_DIR.');
  }

  const requiredDirs = [
    'packages/arduino/hardware/avr',
    'packages/arduino/tools/avr-gcc',
    'packages/arduino/tools/avrdude',
    'packages/builtin/tools/ctags',
    'packages/builtin/tools/serial-discovery',
    'packages/builtin/tools/mdns-discovery'
  ];

  for (const rel of requiredDirs) {
    const src = path.join(arduino15Dir, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Required Arduino toolchain directory missing: ${src}`);
    }
  }

  console.log('Staging self-contained Arduino bundle...');
  console.log(`  arduino-cli : ${cliSrc}`);
  console.log(`  Arduino15   : ${arduino15Dir}`);
  console.log(`  AFMotor_R4  : ${afMotorSrc}`);

  fs.rmSync(BUNDLE_DIR, { recursive: true, force: true });
  fs.mkdirSync(BUNDLE_DIR, { recursive: true });

  fs.copyFileSync(cliSrc, path.join(BUNDLE_DIR, 'arduino-cli.exe'));

  for (const rel of requiredDirs) {
    const src = path.join(arduino15Dir, rel);
    const dest = path.join(BUNDLE_DIR, 'data', rel);
    console.log(`  Copying ${rel}...`);
    copyFiltered(src, dest);
  }

  const builtinLibsSrc = path.join(arduino15Dir, 'libraries');
  const builtinLibsDest = path.join(BUNDLE_DIR, 'data', 'libraries');
  if (fs.existsSync(builtinLibsSrc)) {
    console.log('  Copying built-in Arduino libraries...');
    copyFiltered(builtinLibsSrc, builtinLibsDest);
  } else {
    fs.mkdirSync(builtinLibsDest, { recursive: true });
  }

  const inventoryYaml = [
    'build_cache:',
    '  compilation_count_since_last_purge: 0',
    'installation:',
    `  id: ${crypto.randomUUID()}`,
    `  secret: ${crypto.randomUUID()}`,
    ''
  ].join('\n');
  fs.writeFileSync(path.join(BUNDLE_DIR, 'data', 'inventory.yaml'), inventoryYaml, 'utf8');

  const libDestName = path.basename(afMotorSrc);
  const libDest = path.join(BUNDLE_DIR, 'user', 'libraries', libDestName);
  console.log(`  Copying user library ${libDestName}...`);
  copyFiltered(afMotorSrc, libDest);

  verifyBundle(BUNDLE_DIR);
  const mb = (getDirSizeBytes(BUNDLE_DIR) / (1024 * 1024)).toFixed(2);
  console.log(`Arduino bundle ready at ${BUNDLE_DIR} (${mb} MB)`);
}

try {
  main();
} catch (err) {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
}
