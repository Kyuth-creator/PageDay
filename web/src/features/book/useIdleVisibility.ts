import { useEffect, useRef, useState, type RefObject } from 'react';

export function useIdleVisibility<T extends HTMLElement>(
  enabled: boolean,
  idleMs = 2000,
): { ref: RefObject<T>; visible: boolean } {
  const ref = useRef<T>(null);
  const visibleRef = useRef(false);
  const focusedRef = useRef(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled) return;

    let timeout: number | undefined;

    function showAndScheduleHide() {
      if (!visibleRef.current) {
        visibleRef.current = true;
        setVisible(true);
      }
      if (timeout !== undefined) window.clearTimeout(timeout);
      if (focusedRef.current) return;
      timeout = window.setTimeout(() => {
        visibleRef.current = false;
        setVisible(false);
      }, idleMs);
    }

    function onFocusIn(event: FocusEvent) {
      if (!ref.current?.contains(event.target as Node)) return;
      focusedRef.current = true;
      showAndScheduleHide();
    }

    function onFocusOut(event: FocusEvent) {
      if (!ref.current?.contains(event.target as Node)) return;
      if (
        event.relatedTarget instanceof Node &&
        ref.current?.contains(event.relatedTarget)
      ) {
        return;
      }
      focusedRef.current = false;
      showAndScheduleHide();
    }

    const interactionEvents: Array<keyof WindowEventMap> = [
      'scroll',
      'wheel',
      'touchmove',
      'mousemove',
    ];
    interactionEvents.forEach((eventName) => {
      window.addEventListener(eventName, showAndScheduleHide, {
        passive: true,
        capture: eventName === 'scroll',
      });
    });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
      visibleRef.current = false;
      focusedRef.current = false;
      interactionEvents.forEach((eventName) => {
        window.removeEventListener(eventName, showAndScheduleHide, {
          capture: eventName === 'scroll',
        });
      });
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, [enabled, idleMs]);

  return { ref, visible: !enabled || visible };
}
