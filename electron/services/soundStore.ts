import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SoundSettings, SoundSlot, SoundState } from '../../src/shared/types';
import type { LocalDatabase } from '../db/database';

const SETTING_SOUND_CONFIG = 'rh_sound_settings';
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
};

interface StoredSoundConfig {
  enabled: boolean;
  volume: number;
  slots: Record<SoundSlot, { originalName: string; storedFile: string } | null>;
  seededSlots?: Partial<Record<SoundSlot, boolean>>;
}

const DEFAULT_CONFIG: StoredSoundConfig = {
  enabled: true,
  volume: 0.7,
  slots: {
    unlockCommon: null,
    unlockDiamond: null,
    missable: null,
  },
  seededSlots: {},
};

export class SoundStore {
  private readonly soundsDir: string;

  constructor(private readonly db: LocalDatabase) {
    this.soundsDir = path.join(app.getPath('userData'), 'sounds');
    this.seedBundledDefaultsIfUnset();
  }

  private readConfig(): StoredSoundConfig {
    const raw = this.db.getSetting(SETTING_SOUND_CONFIG);
    if (!raw) {
      return {
        ...DEFAULT_CONFIG,
        slots: { ...DEFAULT_CONFIG.slots },
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<StoredSoundConfig>;
      return {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
        volume:
          typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
            ? Math.min(1, Math.max(0, parsed.volume))
            : 0.7,
        slots: {
          unlockCommon: parsed.slots?.unlockCommon ?? null,
          unlockDiamond: parsed.slots?.unlockDiamond ?? null,
          missable: parsed.slots?.missable ?? null,
        },
        seededSlots: parsed.seededSlots ?? {},
      };
    } catch {
      return {
        ...DEFAULT_CONFIG,
        slots: { ...DEFAULT_CONFIG.slots },
      };
    }
  }

  private writeConfig(config: StoredSoundConfig): void {
    this.db.setSetting(SETTING_SOUND_CONFIG, JSON.stringify(config));
  }

  private resolveBundledSoundsDir(): string | null {
    const candidates = [
      path.join(app.getAppPath(), 'build', 'sounds'),
      path.join(process.resourcesPath ?? '', 'build', 'sounds'),
    ];
    for (const dir of candidates) {
      if (dir && fs.existsSync(dir)) {
        return dir;
      }
    }
    return null;
  }

  private seedBundledDefaultsIfUnset(): void {
    const bundledDir = this.resolveBundledSoundsDir();
    if (!bundledDir) return;

    const config = this.readConfig();
    const seededSlots = config.seededSlots ?? {};
    const slots: SoundSlot[] = ['unlockCommon', 'unlockDiamond', 'missable'];
    const extensions = Object.keys(MIME_BY_EXT);

    let changed = false;
    for (const slot of slots) {
      if (config.slots[slot] || seededSlots[slot]) continue;
      for (const ext of extensions) {
        const fullPath = path.join(bundledDir, `${slot}${ext}`);
        if (fs.existsSync(fullPath)) {
          try {
            this.saveFileIntoConfig(config, slot, fullPath);
            seededSlots[slot] = true;
            changed = true;
          } catch {
            // Ignore seed failure for optional bundled audio
          }
          break;
        }
      }
    }

    if (changed) {
      config.seededSlots = seededSlots;
      this.writeConfig(config);
    }
  }

  private saveFileIntoConfig(
    config: StoredSoundConfig,
    slot: SoundSlot,
    sourcePath: string
  ): void {
    const ext = path.extname(sourcePath).toLowerCase();
    if (!MIME_BY_EXT[ext]) {
      throw new Error('Formato de áudio não suportado.');
    }

    const stat = fs.statSync(sourcePath);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_AUDIO_BYTES) {
      throw new Error('Arquivo de áudio inválido ou maior que 5 MB.');
    }

    fs.mkdirSync(this.soundsDir, { recursive: true });

    const previous = config.slots[slot];
    if (previous) {
      try {
        fs.unlinkSync(path.join(this.soundsDir, previous.storedFile));
      } catch {
        // Ignore missing old file
      }
    }

    const storedFile = `${slot}${ext}`;
    fs.copyFileSync(sourcePath, path.join(this.soundsDir, storedFile));
    config.slots[slot] = {
      originalName: path.basename(sourcePath),
      storedFile,
    };
  }

  public setFileFromPath(slot: SoundSlot, sourcePath: string): SoundState {
    const config = this.readConfig();
    this.saveFileIntoConfig(config, slot, sourcePath);
    this.writeConfig(config);
    return this.getState();
  }

  public clearFile(slot: SoundSlot): SoundState {
    const config = this.readConfig();
    const previous = config.slots[slot];
    if (previous) {
      try {
        fs.unlinkSync(path.join(this.soundsDir, previous.storedFile));
      } catch {
        // Ignore missing file
      }
    }
    config.slots[slot] = null;
    config.seededSlots = { ...(config.seededSlots ?? {}), [slot]: true };
    this.writeConfig(config);
    return this.getState();
  }

  public setEnabled(enabled: boolean): SoundState {
    const config = this.readConfig();
    config.enabled = Boolean(enabled);
    this.writeConfig(config);
    return this.getState();
  }

  public setVolume(volume: number): SoundState {
    const config = this.readConfig();
    const clamped = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.7;
    config.volume = Number(clamped.toFixed(2));
    this.writeConfig(config);
    return this.getState();
  }

  public getState(): SoundState {
    const config = this.readConfig();
    const dataUrls: Partial<Record<SoundSlot, string>> = {};
    const fileNames: Record<SoundSlot, string | null> = {
      unlockCommon: null,
      unlockDiamond: null,
      missable: null,
    };

    for (const slot of ['unlockCommon', 'unlockDiamond', 'missable'] as SoundSlot[]) {
      const entry = config.slots[slot];
      if (!entry) continue;
      const fullPath = path.join(this.soundsDir, entry.storedFile);
      const ext = path.extname(entry.storedFile).toLowerCase();
      const mime = MIME_BY_EXT[ext];
      if (!mime || !fs.existsSync(fullPath)) continue;

      try {
        const buffer = fs.readFileSync(fullPath);
        fileNames[slot] = entry.originalName;
        dataUrls[slot] = `data:${mime};base64,${buffer.toString('base64')}`;
      } catch {
        // Ignore unreadable audio file
      }
    }

    const settings: SoundSettings = {
      enabled: config.enabled,
      volume: config.volume,
      fileNames,
    };

    return { settings, dataUrls };
  }
}
