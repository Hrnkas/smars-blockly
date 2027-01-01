/**
 * Generates build/icon.png (256x256) and multi-resolution build/icon.ico
 * from media/smars/mascot/happy.svg using Electron's Chromium renderer.
 *
 * Run via: electron scripts/prepare-icon.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const ROOT_DIR = path.resolve(__dirname, '..');
const SVG_PATH = path.join(ROOT_DIR, 'media', 'smars', 'mascot', 'happy.svg');
const BUILD_DIR = path.join(ROOT_DIR, 'build');
const ICON_PNG = path.join(BUILD_DIR, 'icon.png');
const ICON_ICO = path.join(BUILD_DIR, 'icon.ico');
const SIZES = [16, 32, 48, 64, 128, 256];

function createIcoBuffer(entries) {
  const headerSize = 6;
  const dirEntrySize = 16;
  let dataOffset = headerSize + dirEntrySize * entries.length;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // image type: icon
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  for (const { size, buffer } of entries) {
    const entry = Buffer.alloc(dirEntrySize);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 means 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 means 256)
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(buffer.length, 8); // image size
    entry.writeUInt32LE(dataOffset, 12); // offset
    dirEntries.push(entry);
    dataOffset += buffer.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.buffer)]);
}

async function generateIcons() {
  if (!fs.existsSync(SVG_PATH)) {
    throw new Error(`Mascot SVG not found: ${SVG_PATH}`);
  }
  const svgMarkup = fs.readFileSync(SVG_PATH, 'utf8');
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svgMarkup, 'utf8').toString('base64')}`;

  const win = new BrowserWindow({
    width: 300,
    height: 300,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: true
    }
  });

  try {
    await win.loadURL('data:text/html;charset=utf-8,<html><body style="margin:0;background:transparent"></body></html>');

    const rendered = await win.webContents.executeJavaScript(`
      (async () => {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error('Failed to load mascot SVG'));
          img.src = ${JSON.stringify(svgDataUrl)};
        });

        const sizes = ${JSON.stringify(SIZES)};
        const out = [];

        for (const size of sizes) {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');

          const pad = Math.round(size * 0.04);
          const w = size - pad * 2;
          const h = size - pad * 2;
          const r = Math.round(size * 0.22);

          // Rounded square badge background
          ctx.beginPath();
          ctx.moveTo(pad + r, pad);
          ctx.arcTo(pad + w, pad, pad + w, pad + h, r);
          ctx.arcTo(pad + w, pad + h, pad, pad + h, r);
          ctx.arcTo(pad, pad + h, pad, pad, r);
          ctx.arcTo(pad, pad, pad + w, pad, r);
          ctx.closePath();

          const grad = ctx.createLinearGradient(0, pad, 0, pad + h);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(1, '#E8F5E9');
          ctx.fillStyle = grad;
          ctx.fill();

          if (size >= 32) {
            ctx.lineWidth = Math.max(1.5, size * 0.032);
            ctx.strokeStyle = '#2E7D32';
            ctx.stroke();
          }

          // Center mascot SVG inside badge
          const innerPad = Math.round(size * 0.11);
          const innerSize = size - innerPad * 2;
          ctx.drawImage(img, innerPad, innerPad, innerSize, innerSize);

          out.push({
            size,
            dataUrl: canvas.toDataURL('image/png')
          });
        }

        return out;
      })()
    `);

    const entries = rendered.map(({ size, dataUrl }) => {
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
      return { size, buffer: Buffer.from(base64, 'base64') };
    });

    fs.mkdirSync(BUILD_DIR, { recursive: true });
    const largest = entries.find((e) => e.size === 256);
    if (!largest) {
      throw new Error('256x256 icon was not generated');
    }

    fs.writeFileSync(ICON_PNG, largest.buffer);
    fs.writeFileSync(ICON_ICO, createIcoBuffer(entries));

    console.log(`Generated ${ICON_PNG} (${largest.buffer.length} bytes)`);
    console.log(`Generated ${ICON_ICO} (${fs.statSync(ICON_ICO).size} bytes, sizes: ${SIZES.join(', ')})`);
  } finally {
    win.destroy();
  }
}

app.whenReady()
  .then(generateIcons)
  .then(() => {
    app.exit(0);
  })
  .catch((err) => {
    console.error('Icon generation failed:', err);
    app.exit(1);
  });
