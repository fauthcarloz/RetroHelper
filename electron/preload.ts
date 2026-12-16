import { contextBridge, ipcRenderer } from 'electron';
import type {
  ConnectAccountPayload,
  ConnectAccountResult,
  DemoScenarioKey,
  ExeGeneratorResult,
  IslandEventPayload,
  IslandPlacement,
  RetroHelperBridge,
  RetroHelperSnapshot,
  SoundSlot,
  SoundState,
} from '../src/shared/types';

const bridge: RetroHelperBridge = {
  getSnapshot: () => ipcRenderer.invoke('rh:get-snapshot') as Promise<RetroHelperSnapshot>,
  connectAccount: (payload: ConnectAccountPayload) =>
    ipcRenderer.invoke('rh:connect-account', payload) as Promise<ConnectAccountResult>,
  disconnectAccount: () =>
    ipcRenderer.invoke('rh:disconnect-account') as Promise<RetroHelperSnapshot>,
  syncNow: () => ipcRenderer.invoke('rh:sync-now') as Promise<RetroHelperSnapshot>,
  markNewsRead: () => ipcRenderer.invoke('rh:mark-news-read') as Promise<RetroHelperSnapshot>,
  togglePinGame: (gameId: number) =>
    ipcRenderer.invoke('rh:toggle-pin-game', Number(gameId)) as Promise<RetroHelperSnapshot>,
  migratePinnedGames: (gameIds: number[]) =>
    ipcRenderer.invoke('rh:migrate-pins', gameIds) as Promise<RetroHelperSnapshot>,
  updateOpacity: (opacity: number) =>
    ipcRenderer.invoke('rh:update-opacity', opacity) as Promise<RetroHelperSnapshot>,
  getOpenAtLogin: () => ipcRenderer.invoke('rh:get-open-at-login') as Promise<boolean>,
  setOpenAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke('rh:set-open-at-login', Boolean(enabled)) as Promise<boolean>,
  getSoundState: () => ipcRenderer.invoke('rh:get-sound-state') as Promise<SoundState>,
  pickSoundFile: (slot: SoundSlot) =>
    ipcRenderer.invoke('rh:pick-sound-file', slot) as Promise<SoundState>,
  clearSoundFile: (slot: SoundSlot) =>
    ipcRenderer.invoke('rh:clear-sound-file', slot) as Promise<SoundState>,
  setSoundEnabled: (enabled: boolean) =>
    ipcRenderer.invoke('rh:set-sound-enabled', Boolean(enabled)) as Promise<SoundState>,
  setSoundVolume: (volume: number) =>
    ipcRenderer.invoke('rh:set-sound-volume', Number(volume)) as Promise<SoundState>,
  getGameSynopsis: (title: string, consoleName?: string) =>
    ipcRenderer.invoke('rh:get-game-synopsis', title, consoleName) as Promise<string | null>,
  launchExeGenerator: () =>
    ipcRenderer.invoke('rh:launch-exe-generator') as Promise<ExeGeneratorResult>,
  setDemoScenario: (scenario: DemoScenarioKey) =>
    ipcRenderer.invoke('rh:set-demo-scenario', scenario) as Promise<RetroHelperSnapshot>,
  triggerDemoEvent: (
    kind: 'unlock' | 'missable' | 'radar_unavailable' | 'borderless_tip',
    points: number
  ) =>
    ipcRenderer.invoke('rh:trigger-demo-event', kind, points) as Promise<void>,
  setOverlayInteractive: (interactive: boolean) => {
    ipcRenderer.send('rh:set-overlay-interactive', Boolean(interactive));
  },
  focusOverlay: () => {
    ipcRenderer.send('rh:focus-overlay');
  },
  blurOverlay: () => {
    ipcRenderer.send('rh:blur-overlay');
  },
  startWindowDrag: (pointerOffsetFromIslandCenterX: number) => {
    ipcRenderer.send('rh:drag-start', Number(pointerOffsetFromIslandCenterX) || 0);
  },
  endWindowDrag: () => {
    ipcRenderer.send('rh:drag-end');
  },
  openExternalUrl: (url: string) => {
    ipcRenderer.send('rh:open-external', String(url));
  },
  onSnapshot: (callback: (snapshot: RetroHelperSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: RetroHelperSnapshot) => {
      callback(snapshot);
    };
    ipcRenderer.on('rh:snapshot', listener);
    return () => {
      ipcRenderer.removeListener('rh:snapshot', listener);
    };
  },
  onPlacementChange: (callback: (placement: IslandPlacement) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, placement: IslandPlacement) => {
      callback(placement);
    };
    ipcRenderer.on('rh:placement', listener);
    return () => {
      ipcRenderer.removeListener('rh:placement', listener);
    };
  },
  onIslandEvent: (callback: (payload: IslandEventPayload) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: IslandEventPayload) => {
      callback(payload);
    };
    ipcRenderer.on('rh:island-event', listener);
    return () => {
      ipcRenderer.removeListener('rh:island-event', listener);
    };
  },
  onCollapseRequest: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('rh:collapse', listener);
    return () => {
      ipcRenderer.removeListener('rh:collapse', listener);
    };
  },
  onExpandRequest: (callback: (openSettings?: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, openSettings?: boolean) => {
      callback(openSettings);
    };
    ipcRenderer.on('rh:expand', listener);
    return () => {
      ipcRenderer.removeListener('rh:expand', listener);
    };
  },
  onToggleExpandRequest: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('rh:toggle-expand', listener);
    return () => {
      ipcRenderer.removeListener('rh:toggle-expand', listener);
    };
  },
};

contextBridge.exposeInMainWorld('retroHelper', bridge);