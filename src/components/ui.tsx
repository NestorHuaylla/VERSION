import React from 'react';

export function StatusText({
  status,
  tone,
}: {
  status: string;
  tone: 'emerald' | 'amber' | 'red' | 'slate' | 'indigo';
}) {
  const styles = {
    emerald: 'text-emerald-600 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    red: 'text-red-600 dark:text-red-400',
    slate: 'text-neutral-500 dark:text-neutral-400',
    indigo: 'text-indigo-600 dark:text-indigo-400',
  };

  return (
    <span className={`font-mono text-xs font-medium tracking-tight whitespace-nowrap ${styles[tone]}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function getOrderTone(status: string): 'emerald' | 'amber' | 'red' | 'slate' | 'indigo' {
  switch (status) {
    case 'CERRADA':
    case 'DESPACHADA':
    case 'ASN_ENVIADO':
    case 'LISTA_PARA_DESPACHO':
      return 'emerald';
    case 'PLANIFICADA':
    case 'CONFIRMADA':
    case 'EN_PRODUCCION':
      return 'indigo';
    case 'RECIBIDA':
    case 'VALIDADA':
      return 'amber';
    case 'BLOQUEADA':
    case 'RECHAZADA':
    case 'CANCELADA':
      return 'red';
    default:
      return 'slate';
  }
}

export function getLotTone(status: string): 'emerald' | 'amber' | 'red' | 'slate' {
  switch (status) {
    case 'LIBERADO':
      return 'emerald';
    case 'CUARENTENA':
      return 'amber';
    case 'BLOQUEADO':
    case 'RECHAZADO':
      return 'red';
    default:
      return 'slate';
  }
}

export function EditorialHeader({
  eyebrow,
  titleLine1,
  titleLine2,
  subtitle,
  action,
}: {
  eyebrow?: string;
  titleLine1: string;
  titleLine2?: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="pt-8 pb-10 border-b border-black/10 dark:border-white/15 animate-metalab-fade-up">
      {eyebrow && (
        <p className="font-mono text-xs tracking-wider text-neutral-500 dark:text-neutral-400 mb-4">
          {eyebrow}
        </p>
      )}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-4xl">
          <h1 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-light leading-[0.98] text-neutral-950 dark:text-white">
            <span>{titleLine1}</span>
            {titleLine2 && (
              <>
                <span className="inline-block align-middle mx-4 h-px w-12 sm:w-20 bg-neutral-400 dark:bg-white/40" aria-hidden="true" />
                <span className="block sm:inline italic font-normal text-neutral-700 dark:text-neutral-200">
                  {titleLine2}
                </span>
              </>
            )}
          </h1>
          <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 mt-5 max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        </div>
        {action && <div className="shrink-0 flex flex-wrap items-center gap-2.5">{action}</div>}
      </div>
    </header>
  );
}

export function FeedbackBanner({
  feedback,
  onDismiss,
}: {
  feedback: { ok: boolean; message: string } | null;
  onDismiss: () => void;
}) {
  if (!feedback) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-start justify-between gap-4 px-5 py-3.5 rounded-2xl border text-sm backdrop-blur-md animate-metalab-fade-up ${
        feedback.ok
          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
          : 'bg-red-500/10 border-red-500/30 text-red-800 dark:text-red-200'
      }`}
    >
      <div>
        <span className="font-semibold mr-2">
          {feedback.ok ? 'Confirmado:' : 'Validación / Excepción:'}
        </span>
        <span>{feedback.message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="text-xs font-medium underline underline-offset-4 shrink-0 hover:opacity-75"
        aria-label="Cerrar notificación"
      >
        Cerrar
      </button>
    </div>
  );
}

export function formatKpi(value: number | null, suffix = '%'): string {
  if (value === null) return 'No aplicable';
  return `${value}${suffix}`;
}

export const metalabInputClass =
  'w-full px-3.5 py-2.5 text-sm rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-white/[0.04] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-colors';

export const metalabSelectClass =
  'px-3.5 py-2.5 text-sm rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-colors';

export const metalabPillButtonClass = (active: boolean) =>
  `px-4 py-1.5 text-xs font-medium rounded-full border transition-all duration-200 whitespace-nowrap shrink-0 ${
    active
      ? 'bg-neutral-950 text-white border-neutral-950 dark:bg-white dark:text-black dark:border-white'
      : 'bg-black/[0.04] text-neutral-700 border-black/10 hover:bg-black/10 dark:bg-white/[0.07] dark:text-neutral-200 dark:border-white/12 dark:hover:bg-white/15'
  }`;

export const metalabPrimaryButtonClass =
  'inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-full bg-neutral-950 text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 transition-all duration-200 whitespace-nowrap shrink-0';

export const metalabGhostButtonClass =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-black/15 dark:border-white/15 bg-transparent text-neutral-800 dark:text-neutral-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.09] transition-all duration-200 whitespace-nowrap shrink-0';
