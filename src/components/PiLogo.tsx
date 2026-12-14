import React from 'react';

interface PiLogoProps {
  size?: number;
  className?: string;
}

export const PiLogo: React.FC<PiLogoProps> = ({ size = 40, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="piRingGrad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5b5bff" />
          <stop offset="100%" stopColor="#aa88ff" />
        </linearGradient>
      </defs>
      <circle
        cx="32"
        cy="32"
        r="27"
        stroke="url(#piRingGrad)"
        strokeWidth="3.2"
        fill="rgba(91, 91, 255, 0.1)"
      />
      {/* Crisp vector π symbol */}
      <path
        d="M17 24.5C19.5 22 22.5 22 25.5 22H47"
        stroke="#ffffff"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      <path
        d="M27.5 22.5L24.2 42.5"
        stroke="#ffffff"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      <path
        d="M38.5 22.5L38.2 38.5C38.2 41.5 40 43.2 42.5 42.8C44.2 42.5 45.4 41.3 46 39.8"
        stroke="#aa88ff"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
    </svg>
  );
};
