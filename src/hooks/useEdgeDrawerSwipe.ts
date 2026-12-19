import { useCallback, useRef } from 'react';
import type React from 'react';

interface UseEdgeDrawerSwipeOptions {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  overlayStackRef: React.RefObject<readonly string[]>;
}

function hasHorizontalScrollAncestor(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('input, textarea, select, [role="slider"], [data-no-drawer-swipe="true"]')) {
    return true;
  }
  let cur: HTMLElement | null = target;
  while (cur && cur !== document.body) {
    const style = window.getComputedStyle(cur);
    const overflowX = style.overflowX;
    if (
      (overflowX === 'auto' || overflowX === 'scroll') &&
      cur.scrollWidth > cur.clientWidth + 6
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

export function useEdgeDrawerSwipe({
  sidebarOpen,
  setSidebarOpen,
  overlayStackRef,
}: UseEdgeDrawerSwipeOptions) {
  const edgeSwipeRef = useRef<{
    x: number;
    y: number;
    mode: 'open' | 'close';
    handled: boolean;
  } | null>(null);

  const handleRootTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (typeof window === 'undefined' || window.innerWidth >= 1024 || e.touches.length !== 1) {
        edgeSwipeRef.current = null;
        return;
      }
      const touch = e.touches[0];
      if (!sidebarOpen) {
        if (overlayStackRef.current.length > 0) return;
        if (hasHorizontalScrollAncestor(e.target)) return;
        const targetEl =
          e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement;
        if (touch.clientX > 24 && targetEl?.closest('[data-swipe-card="true"]')) {
          edgeSwipeRef.current = null;
          return;
        }
        // Wide inward zone so user can swipe right comfortably without hitting Android's left-edge Back gesture
        const maxOpenStartX = Math.min(280, Math.round(window.innerWidth * 0.65));
        if (touch.clientX <= maxOpenStartX) {
          edgeSwipeRef.current = { x: touch.clientX, y: touch.clientY, mode: 'open', handled: false };
        }
      } else if (overlayStackRef.current[overlayStackRef.current.length - 1] === 'sidebar') {
        edgeSwipeRef.current = { x: touch.clientX, y: touch.clientY, mode: 'close', handled: false };
      }
    },
    [overlayStackRef, sidebarOpen]
  );

  const handleRootTouchMove = useCallback(
    (e: React.TouchEvent) => {
      const st = edgeSwipeRef.current;
      if (!st || st.handled || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - st.x;
      const dy = touch.clientY - st.y;
      if (Math.abs(dy) > 30 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        edgeSwipeRef.current = null;
        return;
      }
      if (st.mode === 'open' && dx > 26 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        st.handled = true;
        setSidebarOpen(true);
      } else if (st.mode === 'close' && dx < -26 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        st.handled = true;
        setSidebarOpen(false);
      }
    },
    [setSidebarOpen]
  );

  const handleRootTouchEnd = useCallback(() => {
    edgeSwipeRef.current = null;
  }, []);

  return {
    handleRootTouchStart,
    handleRootTouchMove,
    handleRootTouchEnd,
  };
}
