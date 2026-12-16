import type { IslandEventPayload, SoundSlot, SoundState } from '../shared/types';

let currentAudio: HTMLAudioElement | null = null;

export function stopCurrentSound(): void {
  if (!currentAudio) return;
  try {
    currentAudio.pause();
    currentAudio.currentTime = 0;
  } catch {
    // Ignore audio reset errors
  }
  currentAudio = null;
}

export function playSoundDataUrl(dataUrl: string | undefined, volume: number): void {
  if (!dataUrl || volume <= 0) return;
  stopCurrentSound();

  const audio = new Audio(dataUrl);
  audio.volume = Math.min(1, Math.max(0, volume));
  audio.addEventListener(
    'ended',
    () => {
      if (currentAudio === audio) {
        currentAudio = null;
      }
    },
    { once: true }
  );
  currentAudio = audio;
  void audio.play().catch(() => {
    if (currentAudio === audio) {
      currentAudio = null;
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
