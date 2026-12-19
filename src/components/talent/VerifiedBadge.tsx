import React from 'react';

interface VerifiedBadgeProps {
  size?: 'sm' | 'md';
  className?: string;
}

/** Lencana centang terverifikasi berbentuk rosette simetris khas YUKU. */
export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({ size = 'sm', className = '' }) => (
  <span
    role="img"
    aria-label="Terverifikasi"
    title="Identitas terverifikasi"
    className={`inline-flex shrink-0 items-center justify-center align-middle ${
      size === 'md' ? 'w-5 h-5' : 'w-[18px] h-[18px]'
    } ${className}`}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-full w-full">
      <path
        d="M 10.12 1.97 Q 12 1 13.88 1.97 Q 15.75 2.95 17.76 3.58 Q 19.78 4.22 20.42 6.24 Q 21.05 8.25 22.03 10.12 Q 23 12 22.03 13.88 Q 21.05 15.75 20.42 17.76 Q 19.78 19.78 17.76 20.42 Q 15.75 21.05 13.88 22.03 Q 12 23 10.12 22.03 Q 8.25 21.05 6.24 20.42 Q 4.22 19.78 3.58 17.76 Q 2.95 15.75 1.97 13.88 Q 1 12 1.97 10.12 Q 2.95 8.25 3.58 6.24 Q 4.22 4.22 6.24 3.58 Q 8.25 2.95 10.12 1.97 Z"
        fill="#7046D8"
        stroke="#C9B8FF"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="m7.3 12.1 3.1 3.1 6.4-6.6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);
