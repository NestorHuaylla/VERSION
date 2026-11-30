import React from 'react';
import { ArrowRight } from 'lucide-react';

interface CrystalSpiralHeroProps {
  onStart: () => void;
}

/**
 * Minimalist Executive Start Screen Overlay floating cleanly above the persistent
 * infinite-loop smoked-obsidian liquid canvas (LiquidChromeBackdrop).
 */
export const CrystalSpiralHero: React.FC<CrystalSpiralHeroProps> = ({ onStart }) => {
  return (
    <section
      aria-label="Pantalla de inicio Produccion-Proveedores"
      className="relative z-10 h-screen w-screen overflow-hidden text-white select-none"
    >
      {/* Clean bottom readability vignette solely behind title & Comenzar button */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#050507] via-[#050507]/82 to-transparent"
      />

      {/* Minimalist Executive Bottom Title + Restrained Hairline + Comenzar CTA */}
      <div className="relative z-10 flex h-full w-full flex-col items-center justify-end px-6 pb-10 sm:pb-14 text-center">
        <div
          aria-hidden="true"
          className="mb-4 h-[1px] w-24 opacity-80"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(168,176,196,0.55) 50%, transparent 100%)',
          }}
        />
        <h1 className="font-editorial text-4xl sm:text-5xl md:text-6xl font-light tracking-[-0.02em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.92)]">
          Produccion-Proveedores
        </h1>
        <p className="mt-2.5 text-sm sm:text-base font-normal tracking-[0.015em] text-[#E4E4E7]/85">
          Aprovisionamiento, control de stock y gestión de proveedores para supermercado
        </p>

        <button
          type="button"
          onClick={onStart}
          className="group mt-7 inline-flex min-h-[48px] items-center gap-3 whitespace-nowrap rounded-full border border-white/30 bg-[#050507]/75 px-8 py-3 text-sm font-medium tracking-[0.04em] text-white transition-all duration-300 hover:border-white hover:bg-white hover:text-[#08080B] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <span>Comenzar</span>
          <ArrowRight
            className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
            aria-hidden="true"
          />
        </button>
      </div>
    </section>
  );
};
