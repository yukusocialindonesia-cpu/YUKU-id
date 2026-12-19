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
        d="M12 1.2 14.7 2.8 17.8 2.5 19.2 5.3 22 6.8 21.5 10 22.8 12.8 20.7 15.2 20.3 18.3 17.3 19.3 15.3 21.7 12.2 21 9.3 22.3 7.1 20.1 4.1 19.2 3.7 16.1 1.5 13.9 2.5 11 1.7 8 4.2 6.1 5.1 3.2 8.2 3.3Z"
        fill="#7046D8"
        stroke="#C9B8FF"
        strokeWidth="1.15"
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
