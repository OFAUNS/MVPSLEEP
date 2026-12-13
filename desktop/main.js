/**
 * Electron Main Process — Windows Full-Screen Transparent Click-Through Desktop Pet (`desktop/main.js`)
 *
 * - Full-screen frameless transparent overlay (`alwaysOnTop: 'screen-saver'`, `focusable: false`)
 * - Selective click-through: empty transparent desktop passes 100% clicks to underlying apps;
 *   hovering or dragging the 3D metallic sphere dynamically unlocks mouse interaction!
 * - Windows System Tray menu for toggle visibility, late-night preview, opening mvpsleep.vercel.app, and quit.
 */

const path = require('node:path');
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, shell, nativeImage } = require('electron');

const POOL_URL = 'https://mvpsleep.vercel.app/';

let mainWin = null;
let tray = null;
let isVisible = true;
let previewLateNight = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function getWorkAreaBounds() {
  const primary = screen.getPrimaryDisplay();
  return primary.workArea || primary.bounds;
}

function syncWindowBounds() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const b = getWorkAreaBounds();
  mainWin.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
}

function rebuildTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: isVisible ? '✓ 顯示透明金屬球' : '顯示透明金屬球',
      click: () => {
        isVisible = !isVisible;
        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('pet:command', { type: 'set-visible', value: isVisible });
          if (!isVisible) {
            mainWin.setIgnoreMouseEvents(true, { forward: true });
          }
        }
        rebuildTrayMenu();
      },
    },
    {
      label: previewLateNight ? '✓ 預覽深夜深海微光' : '預覽深夜深海微光',
      click: () => {
        previewLateNight = !previewLateNight;
        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('pet:command', {
            type: 'set-latenight',
            value: previewLateNight,
          });
        }
        rebuildTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: '🌊 開啟全螢幕活體水池 (mvpsleep.vercel.app)',
      click: () => {
        shell.openExternal(POOL_URL);
      },
    },
    { type: 'separator' },
    {
      label: '結束桌寵',
      click: () => {
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createOverlayWindow() {
  const b = getWorkAreaBounds();

  mainWin = new BrowserWindow({
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWin.setAlwaysOnTop(true, 'screen-saver');
  mainWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWin.setIgnoreMouseEvents(true, { forward: true });

  mainWin.loadFile(path.join(__dirname, 'web', 'index.html'));
  mainWin.on('closed', () => {
    mainWin = null;
  });
}

function createSystemTray() {
  const iconPath = path.join(__dirname, 'icons', 'icon-32.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon);
  tray.setToolTip('活體水池 · 透明金屬球桌寵（右鍵開啟選單）');
  tray.on('double-click', () => {
    shell.openExternal(POOL_URL);
  });
  rebuildTrayMenu();
}

ipcMain.on('pet:set-interactive', (_ev, interactive) => {
  if (!mainWin || mainWin.isDestroyed()) return;
  const allowMouse = Boolean(interactive) && isVisible;
  mainWin.setIgnoreMouseEvents(!allowMouse, { forward: true });
});

ipcMain.on('pet:open-pool', (_ev, url) => {
  if (typeof url === 'string' && url.startsWith('https://')) {
    shell.openExternal(url);
  }
});

app.whenReady().then(() => {
  createOverlayWindow();
  createSystemTray();

  screen.on('display-metrics-changed', syncWindowBounds);
  screen.on('display-added', syncWindowBounds);
  screen.on('display-removed', syncWindowBounds);

  // Optional headless smoke-test exit flag (`--smoke-test`) for automated verification
  if (process.argv.includes('--smoke-test')) {
    setTimeout(() => {
      console.log('DESKTOP_PET_SMOKE_OK');
      app.quit();
    }, 1400);
  }
});

app.on('window-all-closed', () => {
  app.quit();
});
