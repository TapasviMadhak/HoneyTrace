import React, { useId } from 'react';

interface HoneyTraceLogoProps {
  className?: string;
  size?: number;
  showText?: boolean;
}

export const HoneyTraceLogo: React.FC<HoneyTraceLogoProps> = ({
  className = '',
  size = 24,
  showText = false,
}) => {
  // Unique per instance: a gradient defined inside a hidden copy (e.g. the mobile bar) would not render.
  const gid = `ht-honey-${useId().replace(/:/g, '')}`;
  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* Minimalist Vector Icon */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="flex-shrink-0"
      >
        <defs>
          <linearGradient id={gid} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
            <stop stopColor="#d6e3fe" />
            <stop offset="1" stopColor="#5c8df6" />
          </linearGradient>
        </defs>
        {/* Honeycomb cell */}
        <path
          d="M16 3.2 L27.2 9.6 V22.4 L16 28.8 L4.8 22.4 V9.6 Z"
          fill="rgba(92,141,246,0.12)"
          stroke={`url(#${gid})`}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Minimalist Geometric 'H' Core */}
        <path
          d="M11 12 V20 M21 12 V20 M11 16 H21"
          stroke={`url(#${gid})`}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>

      {showText && (
        <div className="truncate">
          <div className="text-[15px] font-semibold leading-none tracking-tight text-white">HoneyTrace</div>
          <div className="mt-1 text-[11px] leading-none text-slate-500">Live SSH honeypot</div>
        </div>
      )}
    </div>
  );
};

export default HoneyTraceLogo;
