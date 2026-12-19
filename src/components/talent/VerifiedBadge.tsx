import React from 'react';
import { Check } from 'lucide-react';

interface VerifiedBadgeProps {
  size?: 'sm' | 'md';
  className?: string;
}

/** Lencana centang "Terverifikasi" yang diletakkan di samping nama talent. */
export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({ size = 'sm', className = '' }) => (
  <span
    role="img"
    aria-label="Terverifikasi"
    title="Identitas terverifikasi"
    className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#DCD0FF] bg-[linear-gradient(145deg,#9B7BFF_0%,#7046D8_45%,#4B2AA8_100%)] text-white align-middle shadow-[0_2px_4px_rgba(54,29,112,0.38),inset_0_1px_1px_rgba(255,255,255,0.65)] ${
      size === 'md' ? 'w-5 h-5' : 'w-[18px] h-[18px]'
    } ${className}`}
  >
    <Check className={`relative z-10 ${size === 'md' ? 'w-3 h-3' : 'w-2.5 h-2.5'} drop-shadow-[0_1px_1px_rgba(35,18,75,0.35)]`} strokeWidth={3.2} />
  </span>
);
