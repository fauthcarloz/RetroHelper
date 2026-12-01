import path from 'node:path';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import { LocalDatabase } from './db/database';
import { EmulatorWatcher } from './services/emulatorWatcher';
import { RetroHelperCoordinator } from './services/raService';
import { createRhTrayIcon } from './trayIcon';
import type { ConnectAccountPayload, DemoScenarioKey } from '../src/shared/types';

const isSmokeTest = process.argv.includes('--smoke-test');
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let db: LocalDatabase | null = null;
let emulatorWatcher: EmulatorWatcher | null = null;
let coordinator: RetroHelperCoordinator | null = null;

// Prevent multiple instances fighting over the top-right Dynamic Island
if (!isSmokeTest) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.show();
        overlayWindow.focus();
        overlayWindow.webContents.send('rh:expand', false);
      }
    });
  }
}

function createOverlayWindow(): BrowserWindow {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width } = primaryDisplay.workArea;

  const winWidth = 416;
  const winHeight = 640;

  const win = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: x + width - winWidth - 12,
    y: y + 8,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: !isSmokeTest,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  win.setAlwaysOnTop(true, 'pop-up-menu');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // Transparent empty pixels pass clicks directly through to Windows / Emulators underneath
  if (!isSmokeTest) {
    win.setIgnoreMouseEvents(true, { forward: true });
  }

  win.on('blur', () => {
    if (!win.isDestroyed()) {
      win.webContents.send('rh:collapse');
      if (!isSmokeTest) {
        win.setIgnoreMouseEvents(true, { forward: true });
      }
    }
  });

  // Open any external RetroAchievements links safely in the default browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://retroachievements.org')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    const indexHtml = path.join(__dirname, '../../dist/index.html');
    void win.loadFile(indexHtml);
  }

  return win;
}

function setupContentSecurityPolicy(): void {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = devServerUrl
      ? "default-src 'self' 'unsafe-inline' http://localhost:5173 ws://localhost:5173; img-src 'self' data: https://media.retroachievements.org https://static.retroachievements.org;"
      : "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: https://media.retroachievements.org https://static.retroachievements.org; connect-src 'self';";

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

function createSystemTray(): void {
  const icon = createRhTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('RetroHelper — Dynamic Island Companion');

  const rebuildMenu = () => {
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Expandir RetroHelper',
        click: () => {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.setIgnoreMouseEvents(false);
            overlayWindow.show();
            overlayWindow.focus();
            overlayWindow.webContents.send('rh:expand', false);
          }
        },
      },
      {
        label: 'Configurações & Conta RA...',
        click: () => {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.setIgnoreMouseEvents(false);
            overlayWindow.show();
            overlayWindow.focus();
            overlayWindow.webContents.send('rh:expand', true);
          }
        },
      },
      {
        label: 'Sincronizar Agora',
        click: () => {
          void coordinator?.syncNow();
        },
      },
      { type: 'separator' },
      {
        label: 'Testar na Dynamic Island (Demo)',
        submenu: [
          {
            label: 'Troféu Bronze (5 pts)',
            click: () => coordinator?.triggerDemoEvent('unlock', 5),
          },
          {
            label: 'Troféu Prata (10 pts)',
            click: () => coordinator?.triggerDemoEvent('unlock', 10),
          },
          {
            label: 'Troféu Ouro (25 pts)',
            click: () => coordinator?.triggerDemoEvent('unlock', 25),
          },
          {
            label: 'Troféu Diamante (50 pts)',
            click: () => coordinator?.triggerDemoEvent('unlock', 50),
          },
          {
            label: 'Alerta de Conquista Perdível',
            click: () => coordinator?.triggerDemoEvent('missable', 25),
          },
          { type: 'separator' },
          {
            label: 'Cenário: Em Jogo (Nome Longo)',
            click: () => coordinator?.setDemoScenario('playing_long'),
          },
          {
            label: 'Cenário: Em Jogo (Nome Curto)',
            click: () => coordinator?.setDemoScenario('playing_short'),
          },
          {
            label: 'Cenário: Fora do Jogo (Com Glow)',
            click: () => coordinator?.setDemoScenario('idle_notif'),
          },
          {
            label: 'Cenário: Fora do Jogo (Limpo)',
            click: () => coordinator?.setDemoScenario('idle_clean'),
          },
          {
            label: 'Usar Conta Real Conectada',
            click: () => coordinator?.resumeLiveModeIfConnected(),
          },
        ],
      },
      { type: 'separator' },
      {
        label: 'Sair do RetroHelper',
        click: () => {
          app.quit();
        },
      },
    ]);
    tray?.setContextMenu(contextMenu);
  };

  rebuildMenu();
  tray.on('click', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setIgnoreMouseEvents(false);
      overlayWindow.show();
      overlayWindow.focus();
      overlayWindow.webContents.send('rh:expand', false);
    }
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('rh:get-snapshot', () => {
    return coordinator!.getSnapshot();
  });

  ipcMain.handle('rh:connect-account', async (_event, payload: ConnectAccountPayload) => {
    return coordinator!.connectAccount(payload);
  });

  ipcMain.handle('rh:disconnect-account', () => {
    return coordinator!.disconnectAccount();
  });

  ipcMain.handle('rh:sync-now', async () => {
    return coordinator!.syncNow();
  });

  ipcMain.handle('rh:mark-news-read', () => {
    return coordinator!.markAllNewsRead();
  });

  ipcMain.handle('rh:update-opacity', (_event, opacity: number) => {
    return coordinator!.setOpacity(opacity);
  });

  ipcMain.handle('rh:set-demo-scenario', (_event, scenario: DemoScenarioKey) => {
    return coordinator!.setDemoScenario(scenario);
  });

  ipcMain.handle('rh:trigger-demo-event', (_event, kind: 'unlock' | 'missable', points: number) => {
    coordinator!.triggerDemoEvent(kind, points);
  });

  ipcMain.on('rh:set-overlay-interactive', (_event, interactive: boolean) => {
    if (!overlayWindow || overlayWindow.isDestroyed() || isSmokeTest) return;
    if (interactive) {
      overlayWindow.setIgnoreMouseEvents(false);
    } else {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    }
  });
}

app.whenReady().then(async () => {
  setupContentSecurityPolicy();

  db = new LocalDatabase();
  emulatorWatcher = new EmulatorWatcher();
  coordinator = new RetroHelperCoordinator({
    db,
    onSnapshotChange: (snapshot) => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('rh:snapshot', snapshot);
      }
    },
    onEventEmit: (payload) => {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('rh:island-event', payload);
      }
    },
  });

  registerIpcHandlers();
  overlayWindow = createOverlayWindow();

  if (!isSmokeTest) {
    createSystemTray();
  }

  // Reposition overlay cleanly if monitor resolution or taskbar workArea changes
  screen.on('display-metrics-changed', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const { x, y, width } = screen.getPrimaryDisplay().workArea;
    overlayWindow.setPosition(x + width - 416 - 12, y + 8);
  });

  if (isSmokeTest) {
    let rendererErrors = 0;
    overlayWindow.webContents.on('render-process-gone', () => {
      rendererErrors += 1;
    });
    overlayWindow.webContents.on('did-fail-load', (_e, code, desc) => {
      console.error('SMOKE_LOAD_FAIL:', code, desc);
      rendererErrors += 1;
    });
    overlayWindow.webContents.on('did-finish-load', async () => {
      const emu = await emulatorWatcher!.scanOnce();
      const snap = coordinator!.getSnapshot();
      setTimeout(() => {
        if (rendererErrors === 0 && snap && typeof snap.settings.opacity === 'number') {
          console.log(
            `RETROHELPER_SMOKE_OK mode=${snap.account.mode} emu=${emu?.displayName ?? 'none'}`
          );
          app.exit(0);
        } else {
          console.error('RETROHELPER_SMOKE_FAILED');
          app.exit(1);
        }
      }, 650);
    });
    return;
  }

  emulatorWatcher.start((info) => {
    coordinator?.updateEmulatorState(info);
  });
  coordinator.start();
});

app.on('window-all-closed', () => {
  // Keep running in background via System Tray on Windows unless quitting explicitly
  if (isSmokeTest) {
    app.quit();
  }
});

app.on('before-quit', () => {
  emulatorWatcher?.stop();
  coordinator?.stop();
  db?.close();
});
