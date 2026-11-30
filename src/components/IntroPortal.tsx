import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import heroSculpture from '../assets/images/metalab_star_clean_1795642811165.jpg';

interface IntroPortalProps {
  onRevealHero: () => void;
  onComplete: () => void;
}

const REPEAT_COUNT = 8;

function formatUtcStamp(): string {
  const now = new Date();
  const h = now.getUTCHours();
  const m = String(now.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m} UTC`;
}

function MarqueeRow({
  text,
  className,
  animClass,
  gapClass = 'gap-24 sm:gap-40',
}: {
  text: string;
  className: string;
  animClass: string;
  gapClass?: string;
}) {
  const items = Array.from({ length: REPEAT_COUNT }, (_, i) => i);
  return (
    <div className="w-full overflow-hidden whitespace-nowrap select-none">
      <div className={`inline-flex w-max ${animClass}`}>
        <div className={`flex items-center shrink-0 pr-24 sm:pr-40 ${gapClass}`}>
          {items.map((i) => (
            <span key={`a-${i}`} className={className}>
              {text}
            </span>
          ))}
        </div>
        <div className={`flex items-center shrink-0 pr-24 sm:pr-40 ${gapClass}`} aria-hidden="true">
          {items.map((i) => (
            <span key={`b-${i}`} className={className}>
              {text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function IntroPortal({ onRevealHero, onComplete }: IntroPortalProps) {
  const [phase, setPhase] = useState<'idle' | 'expanding'>('idle');
  const [fadingOut, setFadingOut] = useState(false);
  const [utcStamp, setUtcStamp] = useState<string>(() => formatUtcStamp());
  const timersRef = useRef<number[]>([]);

  // Keep UTC timestamp live while user remains on the intro screen
  useEffect(() => {
    const interval = window.setInterval(() => {
      setUtcStamp(formatUtcStamp());
    }, 15000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleContinue = useCallback(() => {
    if (phase === 'expanding') return;
    setPhase('expanding');

    // Expand the centered obsidian portal to 100vw x 100vh over 1.05s,
    // then trigger Showcase GSAP choreography and dissolve seamlessly.
    const revealTimer = window.setTimeout(() => {
      onRevealHero();
      setFadingOut(true);
    }, 1020);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 1420);

    timersRef.current.push(revealTimer, doneTimer);
  }, [phase, onRevealHero, onComplete]);

  // Allow Enter / Space or downward scroll to smoothly enter Control Tower
  useEffect(() => {
    if (phase === 'expanding') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleContinue();
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 28) {
        handleContinue();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWheel);
    };
  }, [phase, handleContinue]);

  const isExpanding = phase === 'expanding';

  return (
    <div
      data-testid="metalab-intro-portal"
      data-phase={phase}
      aria-label="Animación de apertura SCM Control Tower"
      className={`fixed inset-0 z-50 bg-white text-black overflow-hidden select-none transition-opacity duration-400 ease-out ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* ====================================================================
          LAYER 1 (z-10): METALAB INFINITE CONTINUOUS KINETIC MARQUEE STAGE
          Persists continuously until the user decides to continue.
      ==================================================================== */}
      <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden">
        {/* Top stamp marquee: EST. 2026 */}
        <div className="absolute top-[11%] inset-x-0">
          <MarqueeRow
            text="EST. 2026"
            className="font-mono text-[11px] sm:text-xs font-medium tracking-[0.06em] text-neutral-900"
            animClass="animate-marquee-stamp-left"
            gapClass="gap-40 sm:gap-72"
          />
        </div>

        {/* Row 1 monumental serif marquee: Cadena */}
        <div className="absolute top-[15%] inset-x-0">
          <MarqueeRow
            text="Cadena"
            className="font-editorial text-[64px] sm:text-[106px] lg:text-[138px] font-light leading-none tracking-[-0.03em] text-black"
            animClass="animate-marquee-left-slow"
            gapClass="gap-28 sm:gap-52"
          />
        </div>

        {/* Upper-mid stamp marquee: LIM, PE */}
        <div className="absolute top-[38%] inset-x-0">
          <MarqueeRow
            text="LIM, PE"
            className="font-mono text-[11px] sm:text-xs font-medium tracking-[0.06em] text-neutral-900"
            animClass="animate-marquee-stamp-left"
            gapClass="gap-44 sm:gap-80"
          />
        </div>

        {/* Row 2 monumental serif marquee: Producción (opposing direction -> right) */}
        <div className="absolute top-[41%] inset-x-0">
          <MarqueeRow
            text="Producción"
            className="font-editorial text-[64px] sm:text-[106px] lg:text-[138px] font-light leading-none tracking-[-0.03em] text-black"
            animClass="animate-marquee-right-mid"
            gapClass="gap-28 sm:gap-52"
          />
        </div>

        {/* Row 3 monumental serif marquee: Suministro (left) */}
        <div className="absolute top-[60%] inset-x-0">
          <MarqueeRow
            text="Suministro"
            className="font-editorial text-[64px] sm:text-[106px] lg:text-[138px] font-light leading-none tracking-[-0.03em] text-black"
            animClass="animate-marquee-left-fast"
            gapClass="gap-28 sm:gap-52"
          />
        </div>

        {/* Lower-mid stamp marquee: 0 -> 1 */}
        <div className="absolute bottom-[13%] inset-x-0">
          <MarqueeRow
            text="0 -> 1"
            className="font-mono text-[11px] sm:text-xs font-medium tracking-[0.06em] text-neutral-900"
            animClass="animate-marquee-stamp-right"
            gapClass="gap-44 sm:gap-72"
          />
        </div>

        {/* Bottom stamp marquee: live UTC time */}
        <div className="absolute bottom-[4%] inset-x-0">
          <MarqueeRow
            text={utcStamp}
            className="font-mono text-[11px] sm:text-xs font-medium tracking-[0.06em] text-neutral-900 tabular-nums"
            animClass="animate-marquee-stamp-right"
            gapClass="gap-48 sm:gap-80"
          />
        </div>
      </div>

      {/* ====================================================================
          LAYER 2 (z-20): CENTERED ROUNDED OBSIDIAN PORTAL -> EXPANDS ON DEMAND
      ==================================================================== */}
      <div
        onClick={handleContinue}
        className={`absolute inset-0 z-20 bg-[#060608] will-change-[clip-path] cursor-pointer ${
          isExpanding ? 'animate-portal-expanding' : 'animate-portal-idle'
        }`}
      >
        <img
          src={heroSculpture}
          alt="Escultura tridimensional en cromo negro obsidiana"
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover object-center opacity-85 ${
            isExpanding ? 'animate-portal-artwork-expanding' : 'animate-portal-artwork-idle'
          }`}
        />

        {/* Dynamic infinite studio specular reflection */}
        <div
          aria-hidden="true"
          className="absolute -inset-24 pointer-events-none animate-metalab-specular-loop mix-blend-screen"
          style={{
            background:
              'radial-gradient(ellipse 46% 34% at 50% 50%, rgba(255, 255, 255, 0.24), rgba(161, 161, 170, 0.10) 45%, transparent 72%)',
          }}
        />

        {/* Obsidian vignette gradients for seamless handoff into #060608 Control Tower */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#060608]/55 via-[#060608]/25 to-[#060608]/95" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#060608]/75 via-transparent to-[#060608]/75" />

        {/* Obsidian velvet veil fading cleanly into #060608 */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 ${
            isExpanding ? 'animate-portal-veil-expanding' : 'animate-portal-veil-idle'
          }`}
          style={{
            background:
              'radial-gradient(circle at 24% 76%, rgba(30, 30, 42, 0.45) 0%, rgba(10, 10, 14, 0.92) 48%, rgba(6, 6, 8, 0.99) 100%)',
          }}
        />
      </div>

      {/* ====================================================================
          LAYER 3 (z-30): MINIMAL INTERACTIVE CONTINUE CONTROL INSIDE MONOLITH
          Stays clean inside the centered vertical obsidian card and dissolves
          immediately once the user triggers portal expansion.
      ==================================================================== */}
      <div
        className={`pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-between py-[21.5vh] transition-opacity duration-250 ease-out ${
          isExpanding ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="font-mono text-[10px] tracking-[0.18em] text-white/75 uppercase">
          SCM // CONTROL TOWER
        </div>

        <button
          type="button"
          onClick={handleContinue}
          className="pointer-events-auto group inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#060608] hover:bg-white/90 text-xs font-mono font-medium tracking-wide shadow-[0_12px_32px_rgba(0,0,0,0.65)] transition-transform duration-300 ease-out hover:scale-[1.03] active:scale-[0.98]"
        >
          <span>Continuar</span>
          <ArrowRight
            className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );
}
