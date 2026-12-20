import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface ActivePointerCatDrag {
  srcKey: string;
  label: string;
  color: string;
  pointerX: number;
  pointerY: number;
}

interface PendingDragState {
  srcKey: string;
  sectionScope: string;
  label: string;
  color: string;
  startX: number;
  startY: number;
  active: boolean;
  pointerType: string;
}

interface UseCategoryPointerDragOptions {
  onReorderByKey: (fromKey: string, toKey: string) => void;
  scopeAttr?: string;
}

/**
 * Pointer-based category drag-and-drop that avoids OS/WebView2 IDropTarget
 * disabled-cursor issues while preserving click-to-collapse behavior.
 */
export function useCategoryPointerDrag({
  onReorderByKey,
  scopeAttr = 'data-cat-drop-section',
}: UseCategoryPointerDragOptions) {
  const [draggingCatKey, setDraggingCatKey] = useState<string | null>(null);
  const [dragOverCatKey, setDragOverCatKey] = useState<string | null>(null);
  const [activeDragPreview, setActiveDragPreview] = useState<ActivePointerCatDrag | null>(null);

  const pendingRef = useRef<PendingDragState | null>(null);
  const overKeyRef = useRef<string | null>(null);
  const suppressClickRef = useRef(false);
  const onReorderRef = useRef(onReorderByKey);
  onReorderRef.current = onReorderByKey;

  const findDropKeyAtPoint = useCallback(
    (clientX: number, clientY: number, sectionScope: string): string | null => {
      if (typeof document === 'undefined') return null;

      const elements = document.elementsFromPoint(clientX, clientY);
      for (const el of elements) {
        const card = (el as HTMLElement).closest?.('[data-cat-drop-key]') as HTMLElement | null;
        if (!card) continue;
        const key = card.getAttribute('data-cat-drop-key');
        const cardSection = card.getAttribute(scopeAttr) || '';
        if (key && (!sectionScope || !cardSection || cardSection === sectionScope)) {
          return key;
        }
      }

      // Bridge small vertical gaps between category containers without losing drop target
      const candidates = document.querySelectorAll<HTMLElement>('[data-cat-drop-key]');
      let bestKey: string | null = null;
      let bestDist = 28;
      candidates.forEach((el) => {
        const key = el.getAttribute('data-cat-drop-key');
        if (!key) return;
        const cardSection = el.getAttribute(scopeAttr) || '';
        if (sectionScope && cardSection && cardSection !== sectionScope) return;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        if (clientX < rect.left - 24 || clientX > rect.right + 24) return;
        const dy =
          clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
        if (dy < bestDist) {
          bestDist = dy;
          bestKey = key;
        }
      });

      return bestKey;
    },
    [scopeAttr]
  );

  useEffect(() => {
    const cleanupCursor = () => {
      if (typeof document !== 'undefined') {
        document.body.style.removeProperty('cursor');
        document.body.style.removeProperty('user-select');
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const pending = pendingRef.current;
      if (!pending) return;

      if (!pending.active) {
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist < 6) return;
        pending.active = true;
        suppressClickRef.current = true;
        setDraggingCatKey(pending.srcKey);
        if (typeof document !== 'undefined') {
          document.body.style.cursor = 'grabbing';
          document.body.style.userSelect = 'none';
        }
      }

      if (pending.pointerType === 'touch' && e.cancelable) {
        e.preventDefault();
      }

      setActiveDragPreview({
        srcKey: pending.srcKey,
        label: pending.label,
        color: pending.color,
        pointerX: e.clientX,
        pointerY: e.clientY,
      });

      const hitKey = findDropKeyAtPoint(e.clientX, e.clientY, pending.sectionScope);
      const nextOver = hitKey && hitKey !== pending.srcKey ? hitKey : null;
      if (overKeyRef.current !== nextOver) {
        overKeyRef.current = nextOver;
        setDragOverCatKey(nextOver);
      }
    };

    const finishDrag = (commit: boolean) => {
      const pending = pendingRef.current;
      if (!pending) return;
      const targetKey = overKeyRef.current;
      const wasActive = pending.active;

      pendingRef.current = null;
      overKeyRef.current = null;
      cleanupCursor();
      setDraggingCatKey(null);
      setDragOverCatKey(null);
      setActiveDragPreview(null);

      if (wasActive) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 180);
        if (commit && targetKey && targetKey !== pending.srcKey) {
          onReorderRef.current(pending.srcKey, targetKey);
        }
      }
    };

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('blur', handlePointerCancel);

    return () => {
      cleanupCursor();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('blur', handlePointerCancel);
    };
  }, [findDropKeyAtPoint]);

  const startHeaderPointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLElement>,
      info: {
        canDrag: boolean;
        key: string;
        label: string;
        color: string;
        sectionScope?: string;
      }
    ) => {
      if (!info.canDrag) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // On touch devices, only start drag when touching the dedicated grip handle
      // so normal vertical scrolling on category headers remains smooth.
      if (e.pointerType === 'touch') {
        const target = e.target as HTMLElement | null;
        if (!target?.closest('[data-cat-drag-handle="true"]')) {
          return;
        }
      }

      pendingRef.current = {
        srcKey: info.key,
        sectionScope: info.sectionScope || '',
        label: info.label,
        color: info.color || '#64748b',
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        pointerType: e.pointerType,
      };
      overKeyRef.current = null;
    },
    []
  );

  const shouldSuppressClick = useCallback(() => suppressClickRef.current, []);

  return {
    draggingCatKey,
    dragOverCatKey,
    activeDragPreview,
    startHeaderPointerDown,
    shouldSuppressClick,
  };
}
