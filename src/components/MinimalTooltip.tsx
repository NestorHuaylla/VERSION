import React, { useId, useState } from 'react';

export type TooltipSide = 'top' | 'bottom';
export type TooltipAlign = 'center' | 'start' | 'end';

export function getTooltipPositionClasses(side: TooltipSide, align: TooltipAlign): string {
  const vertical = side === 'top' ? 'bottom-full mb-2.5' : 'top-full mt-2.5';
  const horizontal =
    align === 'center' ? 'left-1/2' : align === 'start' ? 'left-0' : 'right-0';
  return `${vertical} ${horizontal}`;
}

interface MinimalTooltipProps {
  label: string;
  side?: TooltipSide;
  align?: TooltipAlign;
  children: (triggerProps: {
    'aria-describedby': string;
  }) => React.ReactNode;
}

/**
 * Floating minimal editorial tooltip that echoes Metalab's opening portal timing
 * (cubic-bezier(0.77, 0, 0.175, 1) clip-path + transform unfold, 260ms veil opacity).
 */
export function MinimalTooltip({
  label,
  side = 'top',
  align = 'center',
  children,
}: MinimalTooltipProps) {
  const tooltipId = useId();
  const [visible, setVisible] = useState(false);

  return (
    <span
      className="relative inline-flex group/tooltip"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setVisible(false);
        }
      }}
    >
      {children({ 'aria-describedby': tooltipId })}
      <span
        id={tooltipId}
        role="tooltip"
        aria-hidden={!visible}
        data-side={side}
        data-align={align}
        data-visible={visible ? 'true' : 'false'}
        className={`metalab-tooltip absolute z-40 ${getTooltipPositionClasses(side, align)} whitespace-nowrap rounded-full px-3.5 py-1.5 text-[11px] font-medium tracking-[0.01em] bg-neutral-950/95 text-white border border-black/15 shadow-[0_12px_30px_rgba(0,0,0,0.18)] dark:bg-white/95 dark:text-neutral-950 dark:border-white/25 dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)] backdrop-blur-md select-none`}
      >
        {label}
      </span>
    </span>
  );
}
