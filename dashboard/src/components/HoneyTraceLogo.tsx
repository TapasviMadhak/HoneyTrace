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
  const gid = `ht-brand-${useId().replace(/:/g, '')}`;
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
            <stop stopColor="#a78bfa" />
            <stop offset="0.55" stopColor="#e879f9" />
            <stop offset="1" stopColor="#ff6aa6" />
          </linearGradient>
        </defs>
        {/* Honeycomb cell: the trap */}
        <path
          d="M16 3.2 L27.2 9.6 V22.4 L16 28.8 L4.8 22.4 V9.6 Z"
          fill="rgba(139,92,246,0.14)"
          stroke={`url(#${gid})`}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* The trace: an attacker's path ending at the sensor */}
        <path
          d="M10.2 21 L14.2 15.4 L17.2 17.6 L21 11.6"
          stroke={`url(#${gid})`}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="21.4" cy="11.2" r="2.1" fill="#b4f72a" />
      </svg>

      {showText && (
        <div className="truncate">
          <div className="font-display text-[16px] font-bold leading-none tracking-tight text-white">HoneyTrace</div>
          <div className="mt-1 text-[11px] leading-none text-slate-500">Live SSH honeypot</div>
        </div>
      )}
    </div>
  );
};

export default HoneyTraceLogo;
