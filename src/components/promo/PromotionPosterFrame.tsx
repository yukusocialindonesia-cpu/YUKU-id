import React from 'react';

interface PromotionPosterFrameProps {
  children: React.ReactNode;
  className?: string;
}

/** Stable responsive poster viewport shared by Beranda and Jelajah. */
export const PromotionPosterFrame: React.FC<PromotionPosterFrameProps> = ({ children, className = '' }) => (
  <div className={`relative h-[160px] w-full overflow-hidden rounded-2xl border border-purple-100 bg-[#3D1174] sm:h-[200px] lg:h-[240px] ${className}`}>
    {children}
  </div>
);
