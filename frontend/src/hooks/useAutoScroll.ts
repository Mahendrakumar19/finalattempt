import { RefObject, useEffect } from 'react';

/**
 * Slowly scrolls a box on its own, like a notice-board ticker.
 *
 * The list inside is rendered twice; `loopRef` points at the first copy, and when the
 * scroll passes its height it jumps back by that much, so the loop has no visible seam.
 * It stops while the reader points at, touches, scrolls or tabs into the box, when the
 * box is off screen or the tab is hidden, and never runs for people who ask for reduced motion.
 */
export function useAutoScroll(
  boxRef: RefObject<HTMLElement | null>,
  loopRef: RefObject<HTMLElement | null>,
  { enabled, pxPerSecond = 22 }: { enabled: boolean; pxPerSecond?: number },
) {
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !enabled) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let paused = false;
    let onScreen = true;
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    let last = 0;
    let pos = box.scrollTop;

    const pause = () => {
      paused = true;
      clearTimeout(resumeTimer);
    };
    const resumeLater = (ms = 2500) => {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        paused = false;
        pos = box.scrollTop; // carry on from wherever the reader left it
      }, ms);
    };
    const onWheel = () => { pause(); resumeLater(); };
    const onLeave = () => resumeLater(800);
    const onTouchEnd = () => resumeLater();
    const onFocusOut = (e: FocusEvent) => {
      if (!box.contains(e.relatedTarget as Node | null)) resumeLater(800);
    };

    const step = (t: number) => {
      const dt = last ? Math.min(t - last, 64) : 0;
      last = t;
      if (!paused && onScreen && !document.hidden && box.scrollHeight > box.clientHeight) {
        pos += (pxPerSecond * dt) / 1000;
        const loop = loopRef.current?.offsetHeight || 0;
        if (loop > 0 && pos >= loop) pos -= loop;
        box.scrollTop = pos;
      }
      frame = requestAnimationFrame(step);
    };

    const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
    seen.observe(box);
    box.addEventListener('pointerenter', pause);
    box.addEventListener('pointerleave', onLeave);
    box.addEventListener('touchstart', pause, { passive: true });
    box.addEventListener('touchend', onTouchEnd);
    box.addEventListener('wheel', onWheel, { passive: true });
    box.addEventListener('focusin', pause);
    box.addEventListener('focusout', onFocusOut);
    frame = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(resumeTimer);
      seen.disconnect();
      box.removeEventListener('pointerenter', pause);
      box.removeEventListener('pointerleave', onLeave);
      box.removeEventListener('touchstart', pause);
      box.removeEventListener('touchend', onTouchEnd);
      box.removeEventListener('wheel', onWheel);
      box.removeEventListener('focusin', pause);
      box.removeEventListener('focusout', onFocusOut);
    };
  }, [boxRef, loopRef, enabled, pxPerSecond]);
}
