import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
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
import { ensureRhTrayIconFiles } from './trayIcon';
import type {
  ConnectAccountPayload,
  DemoScenarioKey,
  DockEdge,
  ExeGeneratorResult,
  IslandPlacement,
} from '../src/shared/types';

const isSmokeTest = process.argv.includes('--smoke-test');
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

// Overlay geometry constants
const WIN_WIDTH = 392;
const WIN_HEIGHT = 480;
const SIDE_PAD = 4; // 4px horizontal margin from monitor edges
const EDGE_GAP = 1; // + 2px internal padding = 3px total gap from screen border / Windows taskbar
const IDLE_PILL_W = 42;
const PLAYING_PILL_W = 320;
const EXPANDED_W = 384;

let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let trayIcons: { icoPath: string } | null = null;
let db: LocalDatabase | null = null;
let emulatorWatcher: EmulatorWatcher | null = null;
let coordinator: RetroHelperCoordinator | null = null;

const synopsisCache = new Map<string, string | null>();

let dragTimer: NodeJS.Timeout | null = null;
let activeDragState: {
  pointerOffsetX: number;
  dockEdge: DockEdge;
  anchorXRatio: number;
} | null = null;

function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

function getLoginExecutablePath(): string {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function getOpenAtLoginEnabled(): boolean {
  if (!app.isPackaged) {
    return db?.getSetting('ui_open_at_login') === '1';
  }
  try {
    return app.getLoginItemSettings({ path: getLoginExecutablePath() }).openAtLogin;
  } catch {
    return false;
  }
}

function setOpenAtLoginEnabled(enabled: boolean): boolean {
  db?.setSetting('ui_open_at_login', enabled ? '1' : '0');
  if (!app.isPackaged) {
    return enabled;
  }
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: getLoginExecutablePath(),
    });
    return app.getLoginItemSettings({ path: getLoginExecutablePath() }).openAtLogin;
  } catch {
    return false;
  }
}

async function fetchWikiExtract(lang: 'pt' | 'en', queryTitle: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      queryTitle
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'RetroHelper/1.0 (desktop companion)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { extract?: string; type?: string };
    if (data?.type === 'disambiguation' || !data?.extract) return null;
    const clean = String(data.extract).trim().replace(/\s+/g, ' ');
    if (clean.length < 25) return null;
    return clean.length > 260 ? `${clean.slice(0, 257).trimEnd()}...` : clean;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getGameSynopsisFromWiki(title: string, consoleName?: string): Promise<string | null> {
  const cleanTitle = String(title || '')
    .replace(/^~[^~]+~\s*/g, '')
    .replace(/\s*\[[^\]]+\]\s*/g, ' ')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanTitle) return null;

  const cacheKey = `${(consoleName || '').toLowerCase()}::${cleanTitle.toLowerCase()}`;
  if (synopsisCache.has(cacheKey)) {
    return synopsisCache.get(cacheKey) ?? null;
  }

  const candidates = Array.from(
    new Set(
      [
        cleanTitle,
        `${cleanTitle} (video game)`,
        `${cleanTitle} (jogo eletrônico)`,
        consoleName ? `${cleanTitle} (${consoleName})` : null,
      ].filter((v): v is string => Boolean(v))
    )
  );

  for (const lang of ['pt', 'en'] as const) {
    for (const candidate of candidates) {
      const extract = await fetchWikiExtract(lang, candidate);
      if (extract) {
        synopsisCache.set(cacheKey, extract);
        return extract;
      }
    }
  }

  synopsisCache.set(cacheKey, null);
  return null;
}

function computeOverlayLayout(
  dockEdge: DockEdge,
  anchorXRatio: number
): { winX: number; winY: number; placement: IslandPlacement } {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x: waX, y: waY, width: waW, height: waH } = primaryDisplay.workArea;

  const safeRatio = clamp(0, 1, anchorXRatio);
  const minCenter = waX + SIDE_PAD + IDLE_PILL_W / 2;
  const maxCenter = waX + waW - SIDE_PAD - IDLE_PILL_W / 2;
  const targetScreenCenterX = minCenter + safeRatio * Math.max(1, maxCenter - minCenter);

  const minWinX = waX;
  const maxWinX = Math.max(waX, waX + waW - WIN_WIDTH);
  const winX = clamp(minWinX, maxWinX, Math.round(targetScreenCenterX - WIN_WIDTH / 2));

  const winY =
    dockEdge === 'bottom'
      ? Math.max(waY, waY + waH - WIN_HEIGHT - EDGE_GAP)
      : waY + EDGE_GAP;

  const localCenter = targetScreenCenterX - winX;
  const localLeftFor = (w: number) =>
    Math.round(clamp(SIDE_PAD, WIN_WIDTH - w - SIDE_PAD, localCenter - w / 2));

  return {
    winX,
    winY,
    placement: {
      dockEdge,
      anchorXRatio: safeRatio,
      localLeftCollapsedIdle: localLeftFor(IDLE_PILL_W),
      localLeftCollapsedPlaying: localLeftFor(PLAYING_PILL_W),
      localLeftExpanded: localLeftFor(EXPANDED_W),
    },
  };
}

function applyOverlayPosition(dockEdge: DockEdge, anchorXRatio: number): IslandPlacement {
  const layout = computeOverlayLayout(dockEdge, anchorXRatio);
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    const [curX, curY] = overlayWindow.getPosition();
    if (curX !== layout.winX || curY !== layout.winY) {
      overlayWindow.setPosition(layout.winX, layout.winY, false);
    }
  }
  return layout.placement;
}

function stopWindowDrag(persist = true): void {
  if (dragTimer) {
    clearInterval(dragTimer);
    dragTimer = null;
  }
  if (activeDragState && persist && coordinator) {
    const { dockEdge, anchorXRatio } = activeDragState;
    activeDragState = null;
    applyOverlayPosition(dockEdge, anchorXRatio);
    coordinator.savePlacementSettings(dockEdge, anchorXRatio);
  } else {
    activeDragState = null;
  }
}

// Prevent multiple instances fighting over the Dynamic Island or SQLite database
const canBootApp = isSmokeTest || app.requestSingleInstanceLock();
if (!canBootApp) {
  app.quit();
} else if (!isSmokeTest) {
  app.on('second-instance', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setIgnoreMouseEvents(false);
      overlayWindow.show();
      overlayWindow.focus();
      overlayWindow.webContents.send('rh:expand', false);
    }
  });
}

function createOverlayWindow(
  initialEdge: DockEdge,
  initialRatio: number,
  iconPath?: string
): BrowserWindow {
  const initialLayout = computeOverlayLayout(initialEdge, initialRatio);

  const win = new BrowserWindow({
    width: WIN_WIDTH,
    height: WIN_HEIGHT,
    x: initialLayout.winX,
    y: initialLayout.winY,
    icon: iconPath,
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
    if (activeDragState) return;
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
      ? "default-src 'self' 'unsafe-inline' http://localhost:5173 ws://localhost:5173; img-src 'self' data: https://media.retroachievements.org https://static.retroachievements.org https://retroachievements.org;"
      : "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: https://media.retroachievements.org https://static.retroachievements.org https://retroachievements.org; connect-src 'self' https://pt.wikipedia.org https://en.wikipedia.org;";

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

function updateTrayStatus(isPlaying: boolean, gameTitle?: string | null): void {
  if (!tray || tray.isDestroyed()) return;
  tray.setToolTip(
    isPlaying && gameTitle ? `RetroHelper — Jogando ${gameTitle}` : 'RetroHelper'
  );
}

function createSystemTray(icoPath: string): void {
  tray = new Tray(icoPath);
  tray.setToolTip('RetroHelper');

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
      label: 'Configurações...',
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
      label: 'Posição Rápida na Tela',
      submenu: [
        {
          label: 'Topo · Direita (Padrão)',
          click: () => {
            applyOverlayPosition('top', 1);
            coordinator?.savePlacementSettings('top', 1);
          },
        },
        {
          label: 'Topo · Centro',
          click: () => {
            applyOverlayPosition('top', 0.5);
            coordinator?.savePlacementSettings('top', 0.5);
          },
        },
        {
          label: 'Topo · Esquerda',
          click: () => {
            applyOverlayPosition('top', 0);
            coordinator?.savePlacementSettings('top', 0);
          },
        },
        { type: 'separator' },
        {
          label: 'Base · Direita',
          click: () => {
            applyOverlayPosition('bottom', 1);
            coordinator?.savePlacementSettings('bottom', 1);
          },
        },
        {
          label: 'Base · Centro',
          click: () => {
            applyOverlayPosition('bottom', 0.5);
            coordinator?.savePlacementSettings('bottom', 0.5);
          },
        },
        {
          label: 'Base · Esquerda',
          click: () => {
            applyOverlayPosition('bottom', 0);
            coordinator?.savePlacementSettings('bottom', 0);
          },
        },
      ],
    },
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
          label: 'Voltar ao Modo Real (Automático)',
          click: () => coordinator?.resumeLiveModeIfConnected(),
        },
      ],
    },
    { type: 'separator' },
    {
      label: 'Gerar / Atualizar .exe...',
      click: () => {
        const res = launchExeGeneratorFromApp();
        if (!res.ok && res.error) {
          dialog.showErrorBox('Gerador de .exe', res.error);
        }
      },
    },
    {
      label: 'Sair do RetroHelper',
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setIgnoreMouseEvents(false);
      overlayWindow.show();
      overlayWindow.focus();
      overlayWindow.webContents.send('rh:expand', false);
    }
  });
}

function isProjectSourceDir(candidate: string | undefined | null): candidate is string {
  if (!candidate) return false;
  try {
    return (
      fs.existsSync(path.join(candidate, 'package.json')) &&
      fs.existsSync(path.join(candidate, 'electron')) &&
      fs.existsSync(path.join(candidate, 'src'))
    );
  } catch {
    return false;
  }
}

function resolveProjectRootForGenerator(): string | null {
  const candidates: Array<string | undefined | null> = [];

  if (!app.isPackaged) {
    candidates.push(app.getAppPath());
    candidates.push(path.resolve(__dirname, '../..'));
  }

  try {
    const pkgPath = path.join(app.getAppPath(), 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { rhSourceDir?: string };
      candidates.push(pkg.rhSourceDir);
    }
  } catch {
    // Ignore packaged metadata read errors
  }

  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    candidates.push(process.env.PORTABLE_EXECUTABLE_DIR);
    candidates.push(path.resolve(process.env.PORTABLE_EXECUTABLE_DIR, '..'));
  }

  candidates.push(path.resolve(path.dirname(process.execPath), '../..'));

  for (const candidate of candidates) {
    if (isProjectSourceDir(candidate)) {
      return candidate;
    }
  }
  return null;
}

function launchExeGeneratorFromApp(): ExeGeneratorResult {
  const projectRoot = resolveProjectRootForGenerator();
  if (!projectRoot) {
    return {
      ok: false,
      error:
        'Pasta do código-fonte do RetroHelper não encontrada. Execute Gerar-RetroHelper.exe diretamente na pasta do projeto.',
    };
  }

  const generatorExe = path.join(projectRoot, 'Gerar-RetroHelper.exe');
  if (!fs.existsSync(generatorExe)) {
    return {
      ok: false,
      error: `Gerar-RetroHelper.exe não encontrado em ${projectRoot}.`,
    };
  }

  const args = [`--project=${projectRoot}`];
  if (app.isPackaged) {
    const relaunchTarget = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    args.push(`--relaunch-target=${relaunchTarget}`);
  }

  try {
    const child = spawn(generatorExe, args, {
      cwd: projectRoot,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();

    if (app.isPackaged) {
      setTimeout(() => {
        app.quit();
      }, 250);
    }

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Falha ao iniciar o gerador de .exe: ${msg}` };
  }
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

  ipcMain.handle('rh:get-open-at-login', () => {
    return getOpenAtLoginEnabled();
  });

  ipcMain.handle('rh:set-open-at-login', (_event, enabled: boolean) => {
    return setOpenAtLoginEnabled(Boolean(enabled));
  });

  ipcMain.handle('rh:get-game-synopsis', async (_event, title: string, consoleName?: string) => {
    return getGameSynopsisFromWiki(String(title ?? ''), consoleName ? String(consoleName) : undefined);
  });

  ipcMain.handle('rh:launch-exe-generator', () => {
    return launchExeGeneratorFromApp();
  });

  ipcMain.handle('rh:set-demo-scenario', (_event, scenario: DemoScenarioKey) => {
    return coordinator!.setDemoScenario(scenario);
  });

  ipcMain.handle('rh:trigger-demo-event', (_event, kind: 'unlock' | 'missable', points: number) => {
    coordinator!.triggerDemoEvent(kind, points);
  });

  ipcMain.on('rh:set-overlay-interactive', (_event, interactive: boolean) => {
    if (!overlayWindow || overlayWindow.isDestroyed() || isSmokeTest) return;
    if (interactive || activeDragState) {
      overlayWindow.setIgnoreMouseEvents(false);
    } else {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    }
  });

  ipcMain.on('rh:focus-overlay', () => {
    if (!overlayWindow || overlayWindow.isDestroyed() || isSmokeTest) return;
    overlayWindow.showInactive();
    overlayWindow.focus();
  });

  ipcMain.on('rh:open-external', (_event, rawUrl: string) => {
    if (typeof rawUrl === 'string' && rawUrl.startsWith('https://retroachievements.org')) {
      void shell.openExternal(rawUrl);
    }
  });

  ipcMain.on('rh:drag-start', (_event, pointerOffsetX: number) => {
    if (!overlayWindow || overlayWindow.isDestroyed() || !coordinator || isSmokeTest) return;
    stopWindowDrag(false);

    overlayWindow.setIgnoreMouseEvents(false);
    activeDragState = {
      pointerOffsetX: Number(pointerOffsetX) || 0,
      dockEdge: coordinator.getDockEdge(),
      anchorXRatio: coordinator.getAnchorXRatio(),
    };

    const tickDrag = () => {
      if (!activeDragState || !overlayWindow || overlayWindow.isDestroyed()) {
        stopWindowDrag(false);
        return;
      }

      const cursor = screen.getCursorScreenPoint();
      const { x: waX, y: waY, width: waW, height: waH } = screen.getPrimaryDisplay().workArea;

      const minCenter = waX + SIDE_PAD + IDLE_PILL_W / 2;
      const maxCenter = waX + waW - SIDE_PAD - IDLE_PILL_W / 2;
      const desiredCenter = cursor.x - activeDragState.pointerOffsetX;
      const nextRatio = clamp(
        0,
        1,
        (desiredCenter - minCenter) / Math.max(1, maxCenter - minCenter)
      );

      // Hysteresis around screen vertical midpoint so top/bottom snapping feels deliberate and stable
      const midY = waY + waH / 2;
      let nextEdge = activeDragState.dockEdge;
      if (activeDragState.dockEdge === 'top' && cursor.y > midY + 48) {
        nextEdge = 'bottom';
      } else if (activeDragState.dockEdge === 'bottom' && cursor.y < midY - 48) {
        nextEdge = 'top';
      }

      if (
        Math.abs(nextRatio - activeDragState.anchorXRatio) > 0.0002 ||
        nextEdge !== activeDragState.dockEdge
      ) {
        activeDragState.anchorXRatio = nextRatio;
        activeDragState.dockEdge = nextEdge;
        const placement = applyOverlayPosition(nextEdge, nextRatio);
        overlayWindow.webContents.send('rh:placement', placement);
      }
    };

    tickDrag();
    dragTimer = setInterval(tickDrag, 16);
  });

  ipcMain.on('rh:drag-end', () => {
    stopWindowDrag(true);
  });
}

if (canBootApp) {
  app
    .whenReady()
    .then(async () => {
      setupContentSecurityPolicy();

      trayIcons = ensureRhTrayIconFiles(path.join(app.getPath('userData'), 'icons'));

      db = new LocalDatabase();
      emulatorWatcher = new EmulatorWatcher();
      coordinator = new RetroHelperCoordinator({
        db,
        computePlacement: (edge, ratio) => computeOverlayLayout(edge, ratio).placement,
        onSnapshotChange: (snapshot) => {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.webContents.send('rh:snapshot', snapshot);
          }
          updateTrayStatus(snapshot.isPlaying, snapshot.activeGame?.title);
        },
        onEventEmit: (payload) => {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.webContents.send('rh:island-event', payload);
          }
        },
      });

      // Perform an immediate process check before opening the window so desktop idle vs game state is accurate right away
      const initialEmulator = await emulatorWatcher.scanOnce();
      coordinator.updateEmulatorState(initialEmulator);

      registerIpcHandlers();
      overlayWindow = createOverlayWindow(
        coordinator.getDockEdge(),
        coordinator.getAnchorXRatio(),
        trayIcons.icoPath
      );

      if (!isSmokeTest) {
        createSystemTray(trayIcons.icoPath);
        const snap = coordinator.getSnapshot();
        updateTrayStatus(snap.isPlaying, snap.activeGame?.title);
      }

      // Reposition overlay cleanly if monitor resolution or Windows taskbar workArea changes
      screen.on('display-metrics-changed', () => {
        if (!overlayWindow || overlayWindow.isDestroyed() || !coordinator) return;
        const placement = applyOverlayPosition(
          coordinator.getDockEdge(),
          coordinator.getAnchorXRatio()
        );
        overlayWindow.webContents.send('rh:placement', placement);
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
            if (
              rendererErrors === 0 &&
              snap &&
              typeof snap.settings.opacity === 'number' &&
              snap.isPlaying === Boolean(emu)
            ) {
              console.log(
                `RETROHELPER_SMOKE_OK mode=${snap.account.mode} playing=${snap.isPlaying} dock=${snap.placement.dockEdge} news=${snap.news.length} emu=${emu?.displayName ?? 'none'}`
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
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
      try {
        const logPath = path.join(app.getPath('userData'), 'startup-error.log');
        fs.mkdirSync(path.dirname(logPath), { recursive: true });
        fs.writeFileSync(logPath, `[${new Date().toISOString()}]\n${msg}\n`);
      } catch {
        // Ignore secondary logging errors
      }
      if (!isSmokeTest) {
        dialog.showErrorBox('Erro ao iniciar o RetroHelper', msg);
      }
      app.exit(1);
    });
}

app.on('window-all-closed', () => {
  if (isSmokeTest) {
    app.quit();
  }
});

app.on('before-quit', () => {
  stopWindowDrag(false);
  emulatorWatcher?.stop();
  coordinator?.stop();
  db?.close();
});