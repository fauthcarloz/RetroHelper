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
export function useIslandEventQueue(
  expandedRef: MutableRefObject<boolean>,
  onEventStart?: (event: IslandEventPayload) => void
) {
  const [activeEvent, setActiveEvent] = useState<IslandEventPayload | null>(null);
  const [eventIconSwapped, setEventIconSwapped] = useState(false);
  const [eventBeat, setEventBeat] = useState<1 | 2>(1);
  const [capsuleSpinState, setCapsuleSpinState] = useState<CapsuleSpinState>({
    swapped: false,
    kind: 'unlock',
    tier: 'gold',
  });

  const onEventStartRef = useRef(onEventStart);
  onEventStartRef.current = onEventStart;

  const eventQueueRef = useRef<IslandEventPayload[]>([]);
  const playingEventRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const pausedRef = useRef(false);
  const phaseTimerRef = useRef<{
    remainingMs: number;
    startedAt: number;
    onExpire: () => void;
  } | null>(null);
  const activePhaseTimeoutRef = useRef<number | null>(null);

  const clearEventTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    if (activePhaseTimeoutRef.current !== null) {
      window.clearTimeout(activePhaseTimeoutRef.current);
      activePhaseTimeoutRef.current = null;
    }
    phaseTimerRef.current = null;
    pausedRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      clearEventTimers();
    };
  }, [clearEventTimers]);

  const schedulePhase = useCallback((delayMs: number, onExpire: () => void) => {
    if (activePhaseTimeoutRef.current !== null) {
      window.clearTimeout(activePhaseTimeoutRef.current);
      activePhaseTimeoutRef.current = null;
    }
    phaseTimerRef.current = {
      remainingMs: delayMs,
      startedAt: Date.now(),
      onExpire,
    };
    if (pausedRef.current) return;
    activePhaseTimeoutRef.current = window.setTimeout(() => {
      activePhaseTimeoutRef.current = null;
      phaseTimerRef.current = null;
      onExpire();
    }, delayMs);
  }, []);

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
      onEventStartRef.current?.(next);
      schedulePhase(5000, () => {
        setActiveEvent(null);
        playingEventRef.current = false;
        playNextQueuedEvent();
      });
      return;
    }

    setEventIconSwapped(false);
    setEventBeat(1);
    setActiveEvent(next);
    onEventStartRef.current?.(next);

    const tSpin = window.setTimeout(() => {
      setEventIconSwapped(true);
    }, 35);
    timersRef.current.push(tSpin);

    const finishCapsuleEvent = () => {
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
    };

    schedulePhase(2400, () => {
      setEventBeat(2);
      schedulePhase(2900, finishCapsuleEvent);
    });
  }, [clearEventTimers, expandedRef, schedulePhase]);

  const pauseEventTimer = useCallback(() => {
    if (!playingEventRef.current || pausedRef.current) return;
    pausedRef.current = true;
    if (activePhaseTimeoutRef.current !== null) {
      window.clearTimeout(activePhaseTimeoutRef.current);
      activePhaseTimeoutRef.current = null;
    }
    if (phaseTimerRef.current) {
      const elapsed = Date.now() - phaseTimerRef.current.startedAt;
      phaseTimerRef.current.remainingMs = Math.max(
        400,
        phaseTimerRef.current.remainingMs - elapsed
      );
    }
  }, []);

  const resumeEventTimer = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    if (!playingEventRef.current || !phaseTimerRef.current) return;
    const { remainingMs, onExpire } = phaseTimerRef.current;
    phaseTimerRef.current.startedAt = Date.now();
    activePhaseTimeoutRef.current = window.setTimeout(() => {
      activePhaseTimeoutRef.current = null;
      phaseTimerRef.current = null;
      onExpire();
    }, remainingMs);
  }, []);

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
    pauseEventTimer,
    resumeEventTimer,
  };
}
