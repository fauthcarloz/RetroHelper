import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { IslandEventPayload, TrophyTier } from '../shared/types';

export interface CapsuleSpinState {
  swapped: boolean;
  kind: IslandEventPayload['kind'];
  tier: TrophyTier;
}

/**
 * Gerencia a fila sequencial de eventos da Dynamic Island (toasts na cápsula
 * recolhida em dois tempos e banners compactos quando o painel está expandido).
 */
export function useIslandEventQueue(expandedRef: MutableRefObject<boolean>) {
  const [activeEvent, setActiveEvent] = useState<IslandEventPayload | null>(null);
  const [eventIconSwapped, setEventIconSwapped] = useState(false);
  const [eventBeat, setEventBeat] = useState<1 | 2>(1);
  const [capsuleSpinState, setCapsuleSpinState] = useState<CapsuleSpinState>({
    swapped: false,
    kind: 'unlock',
    tier: 'gold',
  });

  const eventQueueRef = useRef<IslandEventPayload[]>([]);
  const playingEventRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearEventTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearEventTimers();
    };
  }, [clearEventTimers]);

  const resetActiveEvent = useCallback(() => {
    clearEventTimers();
    playingEventRef.current = false;
    setActiveEvent(null);
  }, [clearEventTimers]);

  const playNextQueuedEvent = useCallback(() => {
    if (playingEventRef.current) return;
    const next = eventQueueRef.current.shift();
    if (!next) return;

    playingEventRef.current = true;
    clearEventTimers();

    if (expandedRef.current) {
      setActiveEvent(next);
      const tBannerDone = window.setTimeout(() => {
        setActiveEvent(null);
        playingEventRef.current = false;
        playNextQueuedEvent();
      }, 5000);
      timersRef.current.push(tBannerDone);
      return;
    }

    setEventIconSwapped(false);
    setEventBeat(1);
    setActiveEvent(next);

    const tSpin = window.setTimeout(() => {
      setEventIconSwapped(true);
    }, 35);

    const tBeat2 = window.setTimeout(() => {
      setEventBeat(2);
    }, 2400);

    const tDone = window.setTimeout(() => {
      setCapsuleSpinState({
        swapped: true,
        kind: next.kind,
        tier: next.tier,
      });
      setActiveEvent(null);
      setEventIconSwapped(false);

      const tReverse = window.setTimeout(() => {
        setCapsuleSpinState((prev) => ({ ...prev, swapped: false }));
        playingEventRef.current = false;
        playNextQueuedEvent();
      }, 40);
      timersRef.current.push(tReverse);
    }, 5300);

    timersRef.current.push(tSpin, tBeat2, tDone);
  }, [clearEventTimers, expandedRef]);

  const enqueueEvent = useCallback(
    (payload: IslandEventPayload) => {
      eventQueueRef.current.push(payload);
      playNextQueuedEvent();
    },
    [playNextQueuedEvent]
  );

  return {
    activeEvent,
    eventIconSwapped,
    eventBeat,
    capsuleSpinState,
    enqueueEvent,
    resetActiveEvent,
  };
}
