import { execFile } from 'node:child_process';

export interface ActiveEmulatorInfo {
  processName: string;
  displayName: string;
  sessionMinutes: number;
  detectedGameTitle: string | null;
}

interface EmulatorRule {
  match: string;
  displayName: string;
}

const KNOWN_EMULATORS: readonly EmulatorRule[] = [
  { match: 'retroarch', displayName: 'RetroArch' },
  { match: 'duckstation', displayName: 'DuckStation' },
  { match: 'pcsx2', displayName: 'PCSX2' },
  { match: 'ppsspp', displayName: 'PPSSPP' },
  { match: 'dolphin', displayName: 'Dolphin' },
  { match: 'flycast', displayName: 'Flycast' },
  { match: 'azahar', displayName: 'Azahar (3DS)' },
  { match: 'citra', displayName: 'Citra (3DS)' },
  { match: 'ralibretro', displayName: 'RALibretro' },
  { match: 'emuhawk', displayName: 'BizHawk' },
  { match: 'bizhawk', displayName: 'BizHawk' },
  { match: 'snes9x', displayName: 'Snes9x' },
  { match: 'rasnes9x', displayName: 'RASnes9x' },
  { match: 'mgba', displayName: 'mGBA' },
  { match: 'mesen', displayName: 'Mesen' },
  { match: 'melonds', displayName: 'melonDS' },
  { match: 'project64', displayName: 'Project64' },
  { match: 'rap64', displayName: 'RAP64' },
  { match: 'ranes', displayName: 'RANes' },
  { match: 'ravba', displayName: 'RAVisualBoyAdvance' },
  { match: 'rameka', displayName: 'RAMeka' },
  { match: 'raquasi88', displayName: 'RAQuasi88' },
  { match: 'winarcadia', displayName: 'WinArcadia' },
  { match: 'applewin', displayName: 'AppleWin' },
  { match: 'mednafen', displayName: 'Mednafen' },
  { match: 'ares', displayName: 'Ares' },
  { match: 'blastem', displayName: 'BlastEm' },
  { match: 'fceux', displayName: 'FCEUX' },
  { match: 'desmume', displayName: 'DeSmuME' },
];

export function parseTasklistCsv(stdout: string): string[] {
  if (!stdout) return [];
  const names: string[] = [];
  const lines = stdout.split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('"')) continue;
    const endQuote = line.indexOf('"', 1);
    if (endQuote > 1) {
      names.push(line.slice(1, endQuote));
    }
  }
  return names;
}

export function matchKnownEmulator(
  processes: readonly string[]
): { processName: string; displayName: string } | null {
  for (const proc of processes) {
    const lower = proc.toLowerCase();
    const rule = KNOWN_EMULATORS.find((r) => lower.includes(r.match));
    if (rule) {
      return { processName: proc, displayName: rule.displayName };
    }
  }
  return null;
}

export function extractEmulatorGameTitle(
  rawTitle: string | null | undefined,
  emulatorDisplayName: string
): string | null {
  if (!rawTitle) return null;
  let clean = rawTitle.replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  const emuBase = emulatorDisplayName.replace(/\s*\([^)]*\)\s*/g, '').trim();
  const escapedEmu = emuBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Split by pipe or " - " and drop segments that are just the emulator name/version/FPS
  const segments = clean
    .split(/\s+\|\s+|\s+-\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const isEmulatorOrNoiseSegment = (seg: string): boolean => {
    if (new RegExp(`^${escapedEmu}(\\b|\\s|$)`, 'i').test(seg)) return true;
    if (/^(v?\d+\.\d+[\w.-]*|fps[:\s]*\d+|\d+\s*fps|qt|sdl|dx11|dx12|vulkan|opengl)$/i.test(seg)) {
      return true;
    }
    return false;
  };

  const meaningful = segments.filter((seg) => !isEmulatorOrNoiseSegment(seg));
  if (meaningful.length === 0) return null;

  clean = meaningful.join(' - ').trim();
  // Strip trailing region/revision clutter only if too long; keep clean title
  if (clean.length < 2) return null;
  if (/^(no\s*disc|no\s*game|booting|settings|config|select\s*game)$/i.test(clean)) {
    return null;
  }
  return clean;
}

export class EmulatorWatcher {
  private currentProcess: string | null = null;
  private currentDisplayName: string | null = null;
  private sessionStartedAt: number | null = null;
  private timer: NodeJS.Timeout | null = null;
  private idleScans = 0;
  private stopped = true;

  public async scanOnce(): Promise<ActiveEmulatorInfo | null> {
    if (process.platform !== 'win32') {
      return null;
    }

    let matched: { processName: string; displayName: string } | null = null;

    // Fast-path: when an emulator is already tracked, query only that process name
    // instead of dumping the entire Windows process table every tick.
    if (this.currentProcess) {
      const targeted = await this.listWindowsProcesses(this.currentProcess);
      matched = matchKnownEmulator(targeted);
    }

    if (!matched) {
      const processes = await this.listWindowsProcesses();
      matched = matchKnownEmulator(processes);
    }

    if (!matched) {
      this.currentProcess = null;
      this.currentDisplayName = null;
      this.sessionStartedAt = null;
      this.idleScans += 1;
      return null;
    }

    this.idleScans = 0;
    if (this.currentProcess !== matched.processName || this.sessionStartedAt === null) {
      this.currentProcess = matched.processName;
      this.currentDisplayName = matched.displayName;
      this.sessionStartedAt = Date.now();
    }

    const elapsedMs = Date.now() - this.sessionStartedAt;
    const sessionMinutes = Math.max(1, Math.floor(elapsedMs / 60_000));
    const displayName = this.currentDisplayName ?? matched.displayName;
    const rawWindowTitle = await this.readProcessWindowTitle(this.currentProcess);
    const detectedGameTitle = extractEmulatorGameTitle(rawWindowTitle, displayName);

    return {
      processName: this.currentProcess,
      displayName,
      sessionMinutes,
      detectedGameTitle,
    };
  }

  public start(onChange: (info: ActiveEmulatorInfo | null) => void, intervalMs = 4000): void {
    this.stop();
    this.stopped = false;
    let previousKey = '__init__';

    const scheduleNext = (delayMs: number) => {
      if (this.stopped) return;
      this.timer = setTimeout(() => void tick(), delayMs);
    };

    const tick = async () => {
      if (this.stopped) return;
      let nextDelay = intervalMs;
      try {
        const info = await this.scanOnce();
        const nextKey = info ? `${info.displayName}:${info.sessionMinutes}` : 'none';
        if (nextKey !== previousKey) {
          previousKey = nextKey;
          onChange(info);
        }
        // Step up polling interval when idle on desktop to reduce tasklist spawns.
        if (!info && this.idleScans >= 3) {
          nextDelay = Math.min(10_000, Math.round(intervalMs * 2.5));
        }
      } catch {
        // Ignore transient process list errors
      }
      scheduleNext(nextDelay);
    };

    void tick();
  }

  public stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private listWindowsProcesses(imageNameFilter?: string): Promise<string[]> {
    const args = imageNameFilter
      ? ['/FI', `IMAGENAME eq ${imageNameFilter}`, '/FO', 'CSV', '/NH']
      : ['/FO', 'CSV', '/NH'];

    return new Promise((resolve) => {
      execFile(
        'tasklist.exe',
        args,
        { windowsHide: true, timeout: 4000, maxBuffer: 2 * 1024 * 1024 },
        (err, stdout) => {
          if (err || !stdout) {
            resolve([]);
            return;
          }
          resolve(parseTasklistCsv(stdout));
        }
      );
    });
  }

  private readProcessWindowTitle(processName: string): Promise<string | null> {
    const baseName = processName.replace(/\.exe$/i, '').replace(/[^a-zA-Z0-9._-]/g, '');
    if (!baseName) return Promise.resolve(null);

    const cmd =
      `Get-Process -Name '${baseName}' -ErrorAction SilentlyContinue | ` +
      `Where-Object { $_.MainWindowTitle } | Select-Object -First 1 -ExpandProperty MainWindowTitle`;

    return new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', cmd],
        { windowsHide: true, timeout: 2000 },
        (err, stdout) => {
          if (err || !stdout) {
            resolve(null);
            return;
          }
          const trimmed = stdout.trim();
          resolve(trimmed.length > 0 ? trimmed : null);
        }
      );
    });
  }
}

export function isExclusiveFullscreenNotificationState(state: number): boolean {
  return state === 2 || state === 3;
}

const FULLSCREEN_QUERY_SCRIPT =
  "$sig='[DllImport(\"shell32.dll\")] public static extern int SHQueryUserNotificationState(out int s);';" +
  "$t=Add-Type -MemberDefinition $sig -Name WinNotifyState -Namespace Win32 -PassThru;" +
  "$s=0; $null=$t::SHQueryUserNotificationState([ref]$s); $s";

export function detectWindowsExclusiveFullscreen(): Promise<boolean> {
  if (process.platform !== 'win32') {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', FULLSCREEN_QUERY_SCRIPT],
      { windowsHide: true, timeout: 2500 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(false);
          return;
        }
        const parsed = Number.parseInt(stdout.trim(), 10);
        resolve(Number.isFinite(parsed) && isExclusiveFullscreenNotificationState(parsed));
      }
    );
  });
}
