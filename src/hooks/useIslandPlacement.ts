import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { IslandPlacement } from '../shared/types';

interface PointerDownState {
  pointerId: number;
  startX: number;
  startY: number;
  pointerOffsetX: number;
  islandWidth: number;
}

/**
 * Gerencia posicionamento da Dynamic Island, gestos de arraste entre monitores/bordas
 * e sincronização de interatividade (click-through) da janela overlay.
 */
export function useIslandPlacement(
  initialPlacement: IslandPlacement,
  islandRef: RefObject<HTMLDivElement | null>
) {
  const [livePlacement, setLivePlacement] = useState<IslandPlacement>(initialPlacement);
  const [isDragging, setIsDragging] = useState(false);

  const hoveredRef = useRef(false);
  const pointerDownRef = useRef<PointerDownState | null>(null);
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLivePlacement(initialPlacement);
  }, [initialPlacement]);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
    };
  }, []);

  const syncWindowInteractivity = useCallback((isHover: boolean) => {
    window.retroHelper?.setOverlayInteractive(isHover || draggingRef.current);
  }, []);

  const handleDragPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-no-drag="true"]')) return;

      const islandEl = islandRef.current;
      if (!islandEl) return;

      const rect = islandEl.getBoundingClientRect();
      const islandScreenCenterX = window.screenX + rect.left + rect.width / 2;
      const pointerOffsetX = e.screenX - islandScreenCenterX;

      pointerDownRef.current = {
        pointerId: e.pointerId,
        startX: e.screenX,
        startY: e.screenY,
        pointerOffsetX,
        islandWidth: rect.width,
      };

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    },
    [islandRef]
  );

  const handleDragPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const down = pointerDownRef.current;
    if (!down || down.pointerId !== e.pointerId) return;

    if (!draggingRef.current) {
      const dist = Math.hypot(e.screenX - down.startX, e.screenY - down.startY);
      if (dist >= 5) {
        draggingRef.current = true;
        suppressClickRef.current = true;
        setIsDragging(true);
        window.retroHelper?.startWindowDrag(down.pointerOffsetX, down.islandWidth);
      }
    }
  }, []);

  const finishDragGesture = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const down = pointerDownRef.current;
    if (!down || down.pointerId !== e.pointerId) return;
    pointerDownRef.current = null;

    if (draggingRef.current) {
      draggingRef.current = false;
      setIsDragging(false);
      window.retroHelper?.endWindowDrag();
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
      suppressTimerRef.current = window.setTimeout(() => {
        suppressTimerRef.current = null;
        suppressClickRef.current = false;
      }, 120);
    }
  }, []);

  return {
    livePlacement,
    setLivePlacement,
    isDragging,
    hoveredRef,
    draggingRef,
    suppressClickRef,
    syncWindowInteractivity,
    handleDragPointerDown,
    handleDragPointerMove,
    finishDragGesture,
  };
}
