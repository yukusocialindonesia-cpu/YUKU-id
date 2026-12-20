import React from 'react';

interface PromotionPosterFrameProps {
  children: React.ReactNode;
  className?: string;
}

/** Exact 16:5 viewport shared by Admin preview, Beranda, and Jelajah. */
export const PromotionPosterFrame: React.FC<PromotionPosterFrameProps> = ({ children, className = '' }) => (
  <div className={`relative aspect-[16/5] w-full overflow-hidden rounded-[18px] border border-[#E8E1EF] bg-[#3D1174] ${className}`}>
    {children}
  </div>
);
