import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const POLL_LOG_INTERVAL_MS = 400;

export function parseRetroArchUnlockLine(line: string): number | null {
  if (!line || !/rcheevos/i.test(line)) return null;
  const match =
    line.match(/\[RCHEEVOS\].*?\b(?:Awarding|Unlocked)\s+achievement\s+#?(\d+)\b/i) ??
    line.match(/\[RCHEEVOS\].*?\bachievement\s+#?(\d+)\s+unlocked\b/i);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function getRetroArchProcessDir(): Promise<string | null> {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "(Get-Process -Name retroarch -ErrorAction SilentlyContinue | Select-Object -First 1).Path",
      ],
      { windowsHide: true, timeout: 2000 },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        const exePath = String(stdout ?? '').trim();
        if (!exePath) {
          resolve(null);
          return;
        }
        resolve(path.dirname(exePath));
      }
    );
  });
}

function readLogDirFromConfig(cfgPath: string): string | null {
  try {
    if (!fs.existsSync(cfgPath)) return null;
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const match = raw.match(/^\s*log_dir\s*=\s*"([^"]+)"/m);
    if (!match) return null;
    const dir = match[1].trim();
    if (!dir || dir === 'default') return null;
    return dir;
  } catch {
    return null;
  }
}

export class RetroArchLogWatcher {
  private running = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private resolving = false;
  private resolvedLogPath: string | null = null;
  private lastOffset: number | null = null;
  private remainder = '';
  private resolveAttempts = 0;

  constructor(private readonly onUnlockId: (achievementId: number) => void) {}

  public setRunning(isRunning: boolean): void {
    if (this.running === isRunning) return;
    this.running = isRunning;

    if (!isRunning) {
      this.stop();
      return;
    }

    this.resolvedLogPath = null;
    this.lastOffset = null;
    this.remainder = '';
    this.resolveAttempts = 0;

    void this.resolveLogPath();
    this.pollTimer = setInterval(() => {
      if (!this.resolvedLogPath) {
        if (this.resolveAttempts < 5) {
          void this.resolveLogPath();
        }
        return;
      }
      this.pollLog();
    }, POLL_LOG_INTERVAL_MS);
  }

  private async resolveLogPath(): Promise<void> {
    if (this.resolving || !this.running) return;
    this.resolving = true;
    this.resolveAttempts += 1;

    try {
      const candidates = new Set<string>();
      const procDir = await getRetroArchProcessDir();

      const roots: string[] = [];
      if (procDir) roots.push(procDir);
      if (process.env.APPDATA) roots.push(path.join(process.env.APPDATA, 'RetroArch'));
      if (process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, 'RetroArch'));

      for (const root of roots) {
        candidates.add(path.join(root, 'logs', 'retroarch.log'));
        candidates.add(path.join(root, 'retroarch.log'));
        const customLogDir = readLogDirFromConfig(path.join(root, 'retroarch.cfg'));
        if (customLogDir) {
          const resolvedDir = path.isAbsolute(customLogDir)
            ? customLogDir
            : path.resolve(root, customLogDir);
          candidates.add(path.join(resolvedDir, 'retroarch.log'));
        }
      }

      let bestPath: string | null = null;
      let bestMtime = 0;
      for (const candidate of candidates) {
        try {
          const stat = fs.statSync(candidate);
          if (stat.isFile() && stat.mtimeMs >= bestMtime) {
            bestMtime = stat.mtimeMs;
            bestPath = candidate;
          }
        } catch {
          // Ignore missing candidates
        }
      }

      if (bestPath && this.running) {
        this.resolvedLogPath = bestPath;
        try {
          this.lastOffset = fs.statSync(bestPath).size;
        } catch {
          this.lastOffset = 0;
        }
      }
    } finally {
      this.resolving = false;
    }
  }

  private pollLog(): void {
    const logPath = this.resolvedLogPath;
    if (!logPath) return;

    let size = 0;
    try {
      size = fs.statSync(logPath).size;
    } catch {
      return;
    }

    if (this.lastOffset === null) {
      this.lastOffset = size;
      return;
    }

    if (size < this.lastOffset) {
      this.lastOffset = 0;
      this.remainder = '';
    }

    if (size === this.lastOffset) return;

    const bytesToRead = size - this.lastOffset;
    if (bytesToRead <= 0 || bytesToRead > 512 * 1024) {
      this.lastOffset = size;
      this.remainder = '';
      return;
    }

    const buffer = Buffer.allocUnsafe(bytesToRead);
    let fd: number | null = null;
    try {
      fd = fs.openSync(logPath, 'r');
      const readBytes = fs.readSync(fd, buffer, 0, bytesToRead, this.lastOffset);
      this.lastOffset += readBytes;
      const text = this.remainder + buffer.subarray(0, readBytes).toString('utf8');
      const lines = text.split(/\r?\n/);
      this.remainder = lines.pop() ?? '';

      for (const line of lines) {
        const achId = parseRetroArchUnlockLine(line);
        if (achId !== null) {
          this.onUnlockId(achId);
        }
      }
    } catch {
      // Ignore transient file read errors while RetroArch writes
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // Ignore close error
        }
      }
    }
  }

  public stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.resolvedLogPath = null;
    this.lastOffset = null;
    this.remainder = '';
  }

  public destroy(): void {
    this.running = false;
    this.stop();
  }
}
