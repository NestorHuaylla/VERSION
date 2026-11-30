import React, { useEffect, useRef, useState } from 'react';

/**
 * Metalab-inspired minimal white dot cursor with velvety inertial follow.
 * Matches the crisp solid white dot seen in the reference video, expanding subtly
 * into a translucent ring only when hovering interactive buttons or links.
 */
export function MetalabCursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const finePointer =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(pointer: fine)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!finePointer) return;
    setEnabled(true);

    let targetX = -100;
    let targetY = -100;
    let currentX = -100;
    let currentY = -100;
    let visible = false;
    let hoveringInteractive = false;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        currentX = targetX;
        currentY = targetY;
        visible = true;
      }
      const target = e.target as HTMLElement | null;
      hoveringInteractive = !!target?.closest('button, a, select, input, [role="button"]');
    };

    const onLeave = () => {
      visible = false;
    };

    const tick = () => {
      currentX += (targetX - currentX) * 0.22;
      currentY += (targetY - currentY) * 0.22;
      const el = dotRef.current;
      if (el) {
        const scale = hoveringInteractive ? 2.4 : 1;
        el.style.opacity = visible ? '1' : '0';
        el.style.transform = `translate3d(${currentX - 5}px, ${currentY - 5}px, 0) scale(${scale})`;
        el.style.backgroundColor = hoveringInteractive
          ? 'rgba(255, 255, 255, 0.16)'
          : 'rgba(255, 255, 255, 0.96)';
        el.style.borderColor = hoveringInteractive
          ? 'rgba(255, 255, 255, 0.9)'
          : 'transparent';
      }
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  if (!enabled) return null;

  return (
    <div
      ref={dotRef}
      aria-hidden="true"
      className="fixed top-0 left-0 z-[60] w-2.5 h-2.5 rounded-full border border-transparent pointer-events-none opacity-0 transition-[opacity,background-color,border-color] duration-200 will-change-transform"
    />
  );
}
