/**
 * Electron main process for SMARS Blockly standalone Windows application.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  shell,
  screen,
  session
} = require('electron');
const { startServer } = require('../server');

const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_PREFERRED_PORT = 38420;

let mainWindow = null;
let serverHandle = null;
let isQuitting = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function getArduinoBundleDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'arduino');
  }
  const devBundleDir = path.join(ROOT_DIR, 'build', 'arduino-bundle');
  if (fs.existsSync(path.join(devBundleDir, 'arduino-cli.exe'))) {
    return devBundleDir;
  }
  return undefined;
}

function getIconPath() {
  const icoPath = path.join(ROOT_DIR, 'build', 'icon.ico');
  if (fs.existsSync(icoPath)) return icoPath;
  const fallback = path.join(ROOT_DIR, 'favicon.png');
  return fs.existsSync(fallback) ? fallback : undefined;
}

function buildMenu() {
  const template = [
    {
      label: 'Datei',
      submenu: [
        { role: 'reload', label: 'Neu laden' },
        { type: 'separator' },
        { role: 'quit', label: 'Beenden', accelerator: 'Alt+F4' }
      ]
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Rückgängig' },
        { role: 'redo', label: 'Wiederholen' },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { role: 'selectAll', label: 'Alles auswählen' }
      ]
    },
    {
      label: 'Ansicht',
      submenu: [
        { role: 'togglefullscreen', label: 'Vollbild' },
        { role: 'toggleDevTools', label: 'Entwicklertools' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function startEmbeddedServer() {
  const preferredPort = process.env.SMARS_PORT !== undefined && process.env.SMARS_PORT !== ''
    ? Number(process.env.SMARS_PORT)
    : DEFAULT_PREFERRED_PORT;
  const bundleDir = getArduinoBundleDir();

  try {
    return await startServer({
      port: Number.isFinite(preferredPort) ? preferredPort : DEFAULT_PREFERRED_PORT,
      host: '127.0.0.1',
      rootDir: ROOT_DIR,
      arduinoBundleDir: bundleDir,
      quiet: true
    });
  } catch (err) {
    if (err && err.code === 'EADDRINUSE' && preferredPort !== 0) {
      return startServer({
        port: 0,
        host: '127.0.0.1',
        rootDir: ROOT_DIR,
        arduinoBundleDir: bundleDir,
        quiet: true
      });
    }
    throw err;
  }
}

function createWindow(url) {
  const serverOrigin = new URL(url).origin;
  const workArea = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width: Math.min(1280, workArea.width),
    height: Math.min(840, workArea.height),
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'SMARS Blockly',
    icon: getIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (targetUrl.startsWith(serverOrigin)) {
      return { action: 'allow' };
    }
    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      shell.openExternal(targetUrl).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    if (workArea.height <= 900) {
      mainWindow.maximize();
    }
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(url);
}

if (gotSingleInstanceLock) {
  app.whenReady().then(async () => {
    buildMenu();

    session.defaultSession.on('will-download', (_event, item) => {
      item.setSaveDialogOptions({ title: 'Datei speichern' });
    });

    serverHandle = await startEmbeddedServer();
    createWindow(serverHandle.url);
  }).catch((err) => {
    const message = err && err.stack ? err.stack : String(err);
    dialog.showErrorBox(
      'SMARS Blockly',
      `Die Anwendung konnte nicht gestartet werden.\n\n${message}`
    );
    app.exit(1);
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', async (event) => {
    if (isQuitting || !serverHandle) return;
    isQuitting = true;
    event.preventDefault();
    try {
      await serverHandle.close();
    } catch (_) {}
    serverHandle = null;
    app.quit();
  });
}
