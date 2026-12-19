import React from 'react';

interface VerifiedBadgeProps {
  size?: 'sm' | 'md';
  className?: string;
}

/** Lencana centang "Terverifikasi" berbentuk rosette simetris khas YUKU. */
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
      className="h-full w-full drop-shadow-[0_1px_1px_rgba(54,29,112,0.18)]"
    >
      <path
        d="M12 1.5c1.2 0 1.7 1.7 2.8 2.2 1.1.5 2.7-.3 3.6.6.9.9.1 2.5.6 3.6.5 1.1 2.2 1.6 2.2 2.8s-1.7 1.7-2.2 2.8c-.5 1.1.3 2.7-.6 3.6-.9.9-2.5.1-3.6.6-1.1.5-1.6 2.2-2.8 2.2s-1.7-1.7-2.8-2.2c-1.1-.5-2.7.3-3.6-.6-.9-.9-.1-2.5-.6-3.6C4.5 12.4 2.8 11.9 2.8 10.7s1.7-1.7 2.2-2.8c.5-1.1-.3-2.7.6-3.6.9-.9 2.5-.1 3.6-.6 1.1-.5 1.6-2.2 2.8-2.2Z"
        fill="#7046D8"
        stroke="#C9B8FF"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <path
        d="m7.6 11.9 2.8 2.8 6-6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);
