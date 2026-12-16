import type { IslandEventPayload, SoundSlot, SoundState } from '../shared/types';

interface DecodedSoundEntry {
  buffer: AudioBuffer;
  startOffsetSec: number;
}

let audioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let currentFallbackAudio: HTMLAudioElement | null = null;
const decodedCache = new Map<string, DecodedSoundEntry>();
const decodingInFlight = new Map<string, Promise<DecodedSoundEntry | null>>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

function findLeadingSilenceOffset(buffer: AudioBuffer): number {
  const threshold = 0.004;
  let earliestSample = buffer.length;

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length && i < earliestSample; i++) {
      if (Math.abs(data[i]) > threshold) {
        earliestSample = i;
        break;
      }
    }
  }

  if (earliestSample >= buffer.length) return 0;
  // Keep a tiny 5ms pre-roll so the initial attack transient is never clipped
  return Math.max(0, earliestSample / buffer.sampleRate - 0.005);
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  try {
    const binary = window.atob(dataUrl.slice(commaIdx + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

async function decodeAndCache(dataUrl: string): Promise<DecodedSoundEntry | null> {
  const cached = decodedCache.get(dataUrl);
  if (cached) return cached;

  const existing = decodingInFlight.get(dataUrl);
  if (existing) return existing;

  const ctx = getAudioContext();
  const raw = dataUrlToArrayBuffer(dataUrl);
  if (!ctx || !raw) return null;

  const task = ctx
    .decodeAudioData(raw)
    .then((buffer) => {
      const entry: DecodedSoundEntry = {
        buffer,
        startOffsetSec: findLeadingSilenceOffset(buffer),
      };
      decodedCache.set(dataUrl, entry);
      return entry;
    })
    .catch(() => null)
    .finally(() => {
      decodingInFlight.delete(dataUrl);
    });

  decodingInFlight.set(dataUrl, task);
  return task;
}

export function preloadSoundDataUrls(dataUrls: Partial<Record<SoundSlot, string>>): void {
  for (const url of Object.values(dataUrls)) {
    if (url) {
      void decodeAndCache(url);
    }
  }
}

export function stopCurrentSound(): void {
  if (currentSource) {
    try {
      currentSource.stop();
      currentSource.disconnect();
    } catch {
      // Ignore already-stopped source errors
    }
    currentSource = null;
  }
  if (currentFallbackAudio) {
    try {
      currentFallbackAudio.pause();
      currentFallbackAudio.currentTime = 0;
    } catch {
      // Ignore audio reset errors
    }
    currentFallbackAudio = null;
  }
}

function playDecodedEntry(ctx: AudioContext, entry: DecodedSoundEntry, volume: number): void {
  stopCurrentSound();
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const source = ctx.createBufferSource();
  source.buffer = entry.buffer;
  const gain = ctx.createGain();
  gain.gain.value = Math.min(1, Math.max(0, volume));

  source.connect(gain);
  gain.connect(ctx.destination);
  source.onended = () => {
    if (currentSource === source) {
      currentSource = null;
    }
    try {
      source.disconnect();
      gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  };

  currentSource = source;
  source.start(0, entry.startOffsetSec);
}

export function playSoundDataUrl(dataUrl: string | undefined, volume: number): void {
  if (!dataUrl || volume <= 0) return;
  const ctx = getAudioContext();
  const cached = decodedCache.get(dataUrl);

  if (ctx && cached) {
    playDecodedEntry(ctx, cached, volume);
    return;
  }

  if (ctx) {
    void decodeAndCache(dataUrl).then((entry) => {
      if (entry) {
        playDecodedEntry(ctx, entry, volume);
      }
    });
    return;
  }

  stopCurrentSound();
  const audio = new Audio(dataUrl);
  audio.volume = Math.min(1, Math.max(0, volume));
  audio.addEventListener(
    'ended',
    () => {
      if (currentFallbackAudio === audio) {
        currentFallbackAudio = null;
      }
    },
    { once: true }
  );
  currentFallbackAudio = audio;
  void audio.play().catch(() => {
    if (currentFallbackAudio === audio) {
      currentFallbackAudio = null;
    }
  });
}

export function getSoundSlotForEvent(event: IslandEventPayload): SoundSlot | null {
  if (event.kind === 'unlock') {
    return event.tier === 'diamond' ? 'unlockDiamond' : 'unlockCommon';
  }
  if (event.kind === 'missable') {
    return 'missable';
  }
  return null;
}

export function playEventSound(event: IslandEventPayload, soundState: SoundState | null): void {
  if (!soundState || !soundState.settings.enabled) return;
  const slot = getSoundSlotForEvent(event);
  if (!slot) return;
  playSoundDataUrl(soundState.dataUrls[slot], soundState.settings.volume);
}
