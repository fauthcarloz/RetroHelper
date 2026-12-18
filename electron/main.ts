import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  powerMonitor,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import { LocalDatabase } from './db/database';
import { EmulatorWatcher } from './services/emulatorWatcher';
import { RetroHelperCoordinator } from './services/raService';
import { SoundStore } from './services/soundStore';
import { ensureRhTrayIconFiles } from './trayIcon';
import { isAllowedExternalRaUrl, isAllowedOfficialNewsUrl } from './security/urlSafety';
import type {
  ConnectAccountPayload,
  DemoScenarioKey,
  DockEdge,
  ExeGeneratorResult,
  IslandEventPayload,
  IslandPlacement,
  SoundSlot,
} from '../src/shared/types';

const isSmokeTest = process.argv.includes('--smoke-test');
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

// Allow achievement/missable audio notifications to play even before any user click in the overlay
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Overlay geometry constants
const WIN_WIDTH = 392;
const WIN_HEIGHT = 480;
const SIDE_PAD = 4; // 4px horizontal margin from monitor edges
const EDGE_GAP = 0; // Window touches screen edge so top/bottom pixel hover always triggers
const IDLE_PILL_W = 42;
const PLAYING_PILL_W = 320;
const EXPANDED_W = 384;

let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let trayIcons: { icoPath: string } | null = null;
let db: LocalDatabase | null = null;
let emulatorWatcher: EmulatorWatcher | null = null;
let coordinator: RetroHelperCoordinator | null = null;
let soundStore: SoundStore | null = null;

const synopsisCache = new Map<string, string | null>();

function setSynopsisCache(key: string, value: string | null): void {
  if (synopsisCache.size >= 200 && !synopsisCache.has(key)) {
    const oldestKey = synopsisCache.keys().next().value;
    if (oldestKey !== undefined) synopsisCache.delete(oldestKey);
  }
  synopsisCache.set(key, value);
}

let dragTimer: NodeJS.Timeout | null = null;
let activeDragState: {
  pointerOffsetX: number;
  pointerOffsetY: number;
  dockEdge: DockEdge;
  anchorXRatio: number;
  displayId: number | null;
  lastWinX: number;
  lastWinY: number;
} | null = null;

function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

function getLoginExecutablePath(): string {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function getOpenAtLoginEnabled(): boolean {
  if (!app.isPackaged) {
    return (db?.getSetting('ui_open_at_login') ?? '1') === '1';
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

function ensureDefaultOpenAtLogin(): void {
  if (!db || isSmokeTest) return;
  const existing = db.getSetting('ui_open_at_login');
  if (existing === null) {
    setOpenAtLoginEnabled(true);
  }
}

function canOpenExternalUrl(rawUrl: unknown): rawUrl is string {
  if (isAllowedExternalRaUrl(rawUrl)) {
    return true;
  }
  if (isAllowedOfficialNewsUrl(rawUrl) && coordinator?.isKnownOfficialNewsUrl(rawUrl)) {
    return true;
  }
  return false;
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
        setSynopsisCache(cacheKey, extract);
        return extract;
      }
    }
  }

  setSynopsisCache(cacheKey, null);
  return null;
}

function resolveDisplay(displayId?: number | null): Electron.Display {
  const allDisplays = screen.getAllDisplays();
  if (typeof displayId === 'number') {
    const found = allDisplays.find((d) => d.id === displayId);
    if (found) return found;
  }
  return screen.getPrimaryDisplay();
}

function computeOverlayLayout(
  dockEdge: DockEdge,
  anchorXRatio: number,
  displayId: number | null = null
): { winX: number; winY: number; placement: IslandPlacement } {
  const targetDisplay = resolveDisplay(displayId);
  const { x: waX, y: waY, width: waW, height: waH } = targetDisplay.workArea;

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
      displayId: targetDisplay.id,
      localLeftCollapsedIdle: localLeftFor(IDLE_PILL_W),
      localLeftCollapsedPlaying: localLeftFor(PLAYING_PILL_W),
      localLeftExpanded: localLeftFor(EXPANDED_W),
    },
  };
}

function applyOverlayPosition(
  dockEdge: DockEdge,
  anchorXRatio: number,
  displayId: number | null = null
): IslandPlacement {
  const layout = computeOverlayLayout(dockEdge, anchorXRatio, displayId);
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
    const cursor = screen.getCursorScreenPoint();
    const nearestDisplay = screen.getDisplayNearestPoint(cursor);
    const { y: waY, height: waH } = nearestDisplay.workArea;
    const midY = waY + waH / 2;

    const snappedEdge: DockEdge = cursor.y >= midY ? 'bottom' : 'top';
    const finalRatio = clamp(0, 1, activeDragState.anchorXRatio);
    const displayId = nearestDisplay.id;

    activeDragState = null;
    const placement = applyOverlayPosition(snappedEdge, finalRatio, displayId);
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('rh:placement', placement);
    }
    coordinator.savePlacementSettings(snappedEdge, finalRatio, displayId);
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
  initialDisplayId: number | null,
  iconPath?: string
): BrowserWindow {
  const initialLayout = computeOverlayLayout(initialEdge, initialRatio, initialDisplayId);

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
    type: process.platform === 'win32' ? 'toolbar' : undefined,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: !isSmokeTest,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setSkipTaskbar(true);
  win.on('show', () => {
    win.setSkipTaskbar(true);
  });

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

  // Open any external RetroAchievements or official RSS links safely in the default browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (canOpenExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, navigationUrl) => {
    if (devServerUrl && navigationUrl.startsWith(devServerUrl)) {
      return;
    }
    event.preventDefault();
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
      ? "default-src 'self' 'unsafe-inline' http://localhost:5173 ws://localhost:5173; img-src 'self' data: https://media.retroachievements.org https://static.retroachievements.org https://retroachievements.org; media-src 'self' data:;"
      : "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: https://media.retroachievements.org https://static.retroachievements.org https://retroachievements.org; media-src 'self' data:; connect-src 'self' https://pt.wikipedia.org https://en.wikipedia.org;";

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

function triggerToggleOverlay(): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  overlayWindow.webContents.send('rh:toggle-expand');
}

function getDevTrayCapabilities(): { showDemoMenu: boolean; showExeGenerator: boolean } {
  const projectRoot = resolveProjectRootForGenerator();
  const hasGeneratorExe = Boolean(
    projectRoot && fs.existsSync(path.join(projectRoot, 'Gerar-RetroHelper.exe'))
  );
  const isDevEnvironment = !app.isPackaged || Boolean(projectRoot);
  return {
    showDemoMenu: isDevEnvironment,
    showExeGenerator: hasGeneratorExe,
  };
}

function buildTrayContextMenu(): Menu {
  const { showDemoMenu, showExeGenerator } = getDevTrayCapabilities();
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'Abrir / Recolher Painel (Alt+R)',
      click: () => triggerToggleOverlay(),
    },
  ];

  if (showDemoMenu) {
    template.push(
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
          {
            label: 'Alerta: Radar de Área Indisponível',
            click: () => coordinator?.triggerDemoEvent('radar_unavailable', 4),
          },
          {
            label: 'Alerta: Dica de Borderless Fullscreen',
            click: () => coordinator?.triggerDemoEvent('borderless_tip', 0),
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
      }
    );
  }

  template.push({ type: 'separator' });

  if (showExeGenerator) {
    template.push({
      label: 'Gerar / Atualizar .exe...',
      click: () => {
        const res = launchExeGeneratorFromApp();
        if (!res.ok && res.error) {
          dialog.showErrorBox('Gerador de .exe', res.error);
        }
      },
    });
  }

  template.push({
    label: 'Sair do RetroHelper',
    click: () => {
      app.quit();
    },
  });

  return Menu.buildFromTemplate(template);
}

function refreshTrayMenu(): void {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(buildTrayContextMenu());
}

function createSystemTray(icoPath: string): void {
  tray = new Tray(icoPath);
  tray.setToolTip('RetroHelper');
  tray.setContextMenu(buildTrayContextMenu());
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

  ipcMain.handle('rh:toggle-pin-game', (_event, gameId: number) => {
    return coordinator!.togglePinGame(Number(gameId));
  });

  ipcMain.handle('rh:migrate-pins', (_event, gameIds: number[]) => {
    return coordinator!.migratePinnedGames(Array.isArray(gameIds) ? gameIds : []);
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

  ipcMain.handle('rh:get-sound-state', () => {
    return soundStore!.getState();
  });

  ipcMain.handle('rh:pick-sound-file', async (_event, slot: SoundSlot) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return soundStore!.getState();
    const result = await dialog.showOpenDialog(overlayWindow, {
      title: 'Escolher arquivo de áudio',
      properties: ['openFile'],
      filters: [{ name: 'Áudios', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return soundStore!.getState();
    }
    return soundStore!.setFileFromPath(slot, result.filePaths[0]);
  });

  ipcMain.handle('rh:clear-sound-file', (_event, slot: SoundSlot) => {
    return soundStore!.clearFile(slot);
  });

  ipcMain.handle('rh:set-sound-enabled', (_event, enabled: boolean) => {
    return soundStore!.setEnabled(Boolean(enabled));
  });

  ipcMain.handle('rh:set-sound-volume', (_event, volume: number) => {
    return soundStore!.setVolume(Number(volume));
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

  ipcMain.handle(
    'rh:trigger-demo-event',
    (_event, kind: IslandEventPayload['kind'], points: number) => {
      coordinator!.triggerDemoEvent(kind, points);
    }
  );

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
    overlayWindow.setIgnoreMouseEvents(false);
    overlayWindow.show();
    overlayWindow.focus();
    coordinator?.requestQuickSync();
  });

  ipcMain.on('rh:blur-overlay', () => {
    if (!overlayWindow || overlayWindow.isDestroyed() || isSmokeTest) return;
    overlayWindow.blur();
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  });

  ipcMain.on('rh:open-external', (_event, rawUrl: string) => {
    if (canOpenExternalUrl(rawUrl)) {
      void shell.openExternal(rawUrl.trim());
    }
  });

  ipcMain.on('rh:drag-start', (_event, pointerOffsetX: number) => {
    if (!overlayWindow || overlayWindow.isDestroyed() || !coordinator || isSmokeTest) return;
    stopWindowDrag(false);

    overlayWindow.setIgnoreMouseEvents(false);
    const startCursor = screen.getCursorScreenPoint();
    const [startWinX, startWinY] = overlayWindow.getPosition();

    activeDragState = {
      pointerOffsetX: Number(pointerOffsetX) || 0,
      pointerOffsetY: startCursor.y - startWinY,
      dockEdge: coordinator.getDockEdge(),
      anchorXRatio: coordinator.getAnchorXRatio(),
      displayId: coordinator.getDisplayId(),
      lastWinX: startWinX,
      lastWinY: startWinY,
    };

    const tickDrag = () => {
      if (!activeDragState || !overlayWindow || overlayWindow.isDestroyed()) {
        stopWindowDrag(false);
        return;
      }

      const cursor = screen.getCursorScreenPoint();
      const nearestDisplay = screen.getDisplayNearestPoint(cursor);
      const { x: waX, y: waY, width: waW, height: waH } = nearestDisplay.workArea;

      const minCenter = waX + SIDE_PAD + IDLE_PILL_W / 2;
      const maxCenter = waX + waW - SIDE_PAD - IDLE_PILL_W / 2;
      const desiredCenter = cursor.x - activeDragState.pointerOffsetX;
      const nextRatio = clamp(
        0,
        1,
        (desiredCenter - minCenter) / Math.max(1, maxCenter - minCenter)
      );

      const layout = computeOverlayLayout(activeDragState.dockEdge, nextRatio, nearestDisplay.id);
      const minWinY = activeDragState.dockEdge === 'bottom' ? waY - WIN_HEIGHT + 48 : waY - 8;
      const maxWinY = activeDragState.dockEdge === 'bottom' ? waY + waH - WIN_HEIGHT + 8 : waY + waH - 48;
      const freeWinY = clamp(minWinY, maxWinY, Math.round(cursor.y - activeDragState.pointerOffsetY));

      if (
        layout.winX !== activeDragState.lastWinX ||
        freeWinY !== activeDragState.lastWinY ||
        nearestDisplay.id !== activeDragState.displayId
      ) {
        activeDragState.anchorXRatio = nextRatio;
        activeDragState.displayId = nearestDisplay.id;
        activeDragState.lastWinX = layout.winX;
        activeDragState.lastWinY = freeWinY;
        overlayWindow.setPosition(layout.winX, freeWinY, false);
        overlayWindow.webContents.send('rh:placement', layout.placement);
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
      ensureDefaultOpenAtLogin();
      emulatorWatcher = new EmulatorWatcher();
      coordinator = new RetroHelperCoordinator({
        db,
        computePlacement: (edge, ratio, displayId) =>
          computeOverlayLayout(edge, ratio, displayId).placement,
        onSnapshotChange: (snapshot) => {
          emulatorWatcher?.setSkipWindowTitle(snapshot.isPlaying);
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
        onOsNotification: (title, body) => {
          if (Notification.isSupported()) {
            try {
              new Notification({ title, body }).show();
            } catch {
              // Ignore OS notification errors
            }
          }
        },
      });

      await coordinator.init();
      soundStore = new SoundStore(db);

      // Perform an immediate process check before opening the window so desktop idle vs game state is accurate right away
      const initialEmulator = await emulatorWatcher.scanOnce();
      coordinator.updateEmulatorState(initialEmulator);

      registerIpcHandlers();
      overlayWindow = createOverlayWindow(
        coordinator.getDockEdge(),
        coordinator.getAnchorXRatio(),
        coordinator.getDisplayId(),
        trayIcons.icoPath
      );

      if (!isSmokeTest) {
        createSystemTray(trayIcons.icoPath);
        const snap = coordinator.getSnapshot();
        updateTrayStatus(snap.isPlaying, snap.activeGame?.title);
        try {
          globalShortcut.register('Alt+R', () => {
            triggerToggleOverlay();
          });
        } catch (err) {
          console.warn('[RetroHelper] Não foi possível registrar o atalho Alt+R:', err);
        }
      }

      // Reposition overlay cleanly if monitor resolution, taskbar workArea, or connected displays change
      const syncOverlayToDisplays = () => {
        if (!overlayWindow || overlayWindow.isDestroyed() || !coordinator) return;
        const placement = applyOverlayPosition(
          coordinator.getDockEdge(),
          coordinator.getAnchorXRatio(),
          coordinator.getDisplayId()
        );
        overlayWindow.webContents.send('rh:placement', placement);
        refreshTrayMenu();
      };

      screen.on('display-metrics-changed', syncOverlayToDisplays);
      screen.on('display-added', syncOverlayToDisplays);
      screen.on('display-removed', syncOverlayToDisplays);

      if (!isSmokeTest) {
        powerMonitor.on('suspend', () => {
          coordinator?.handleSystemSuspend();
        });
        powerMonitor.on('resume', () => {
          coordinator?.handleSystemResume();
        });
      }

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
              typeof snap.isPlaying === 'boolean'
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
  try {
    globalShortcut.unregisterAll();
  } catch {
    // Ignore shortcut cleanup errors
  }
  stopWindowDrag(false);
  emulatorWatcher?.stop();
  coordinator?.stop();
  db?.close();
});