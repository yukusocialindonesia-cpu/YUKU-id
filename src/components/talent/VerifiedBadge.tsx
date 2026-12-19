import React from 'react';

interface VerifiedBadgeProps {
  size?: 'sm' | 'md';
  className?: string;
}

/** Lencana centang "Terverifikasi" berbentuk perisai di samping nama talent. */
export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({ size = 'sm', className = '' }) => (
  <span
    role="img"
    aria-label="Terverifikasi"
    title="Identitas terverifikasi"
    className={`inline-flex shrink-0 items-center justify-center align-middle ${
      size === 'md' ? 'w-5 h-[22px]' : 'w-[18px] h-5'
    } ${className}`}
  >
    <svg
      viewBox="0 0 24 27"
      aria-hidden="true"
      className="h-full w-full drop-shadow-[0_1px_2px_rgba(54,29,112,0.28)]"
    >
      <path
        d="M12 1.5 21.5 5v7.1c0 6.1-3.8 10.2-9.5 13.4C6.3 22.3 2.5 18.2 2.5 12.1V5L12 1.5Z"
        fill="#7046D8"
        stroke="#C9B8FF"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="m7.6 13.1 2.9 2.9 6-6.3"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);
