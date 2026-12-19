import React from 'react';

interface VerifiedBadgeProps {
  size?: 'sm' | 'md';
  className?: string;
}

/** Lencana centang "Terverifikasi" berbentuk rosette khas YUKU. */
export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({ size = 'sm', className = '' }) => (
  <span
    role="img"
    aria-label="Terverifikasi"
    title="Identitas terverifikasi"
    className={`inline-flex shrink-0 items-center justify-center align-middle ${
      size === 'md' ? 'w-5 h-5' : 'w-[18px] h-[18px]'
    } ${className}`}
  >
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-full w-full drop-shadow-[0_1px_1px_rgba(54,29,112,0.22)]"
    >
      <path
        d="M12 1.1c1.15 0 1.72 1.95 2.82 2.28 1.1.33 2.85-.76 3.78-.1.94.67.3 2.64 1.1 3.44.8.8 2.77.16 3.44 1.1.66.93-.43 2.68-.1 3.78.33 1.1 2.28 1.67 2.28 2.82s-1.95 1.72-2.28 2.82c-.33 1.1.76 2.85.1 3.78-.67.94-2.64.3-3.44 1.1-.8.8-.16 2.77-1.1 3.44-.93.66-2.68-.43-3.78-.1C13.72 23.8 13.15 25.75 12 25.75s-1.72-1.95-2.82-2.28c-1.1-.33-2.85.76-3.78.1-.94-.67-.3-2.64-1.1-3.44-.8-.8-2.77-.16-3.44-1.1-.66-.93.43-2.68.1-3.78C.63 14.15-1.32 13.58-1.32 12.43s1.95-1.72 2.28-2.82c.33-1.1-.76-2.85-.1-3.78.67-.94 2.64-.3 3.44-1.1.8-.8.16-2.77 1.1-3.44.93-.66 2.68.43 3.78.1C10.28 1.95 10.85 1.1 12 1.1Z"
        transform="translate(1.32 0) scale(.89)"
        fill="#7046D8"
        stroke="#C9B8FF"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="m7.4 12.2 3 3 6.3-6.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);
