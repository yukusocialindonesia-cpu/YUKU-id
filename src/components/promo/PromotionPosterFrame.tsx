import React from 'react';

interface PromotionPosterFrameProps {
  children: React.ReactNode;
  className?: string;
}

/** Stable responsive poster viewport shared by Beranda and Jelajah. */
export const PromotionPosterFrame: React.FC<PromotionPosterFrameProps> = ({ children, className = '' }) => (
  <div className={`relative h-[96px] w-full overflow-hidden rounded-[18px] border border-[#E8E1EF] bg-[#3D1174] sm:h-[180px] lg:h-[220px] ${className}`}>
    {children}
  </div>
);
