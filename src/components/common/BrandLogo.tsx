import React from 'react';
import { useBranding } from '../../utils/branding';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showTagline?: boolean;
  variant?: 'full' | 'icon';
  inverted?: boolean;
  instant?: boolean;
  srcOverride?: string;
  className?: string;
  onClick?: () => void;
}

const hideBrokenImage = (event: React.SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.style.visibility = 'hidden';
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showTagline = true,
  variant = 'full',
  inverted = false,
  instant = false,
  srcOverride,
  className = '',
  onClick,
}) => {
  const { logoUrl, iconUrl, isLoaded } = useBranding();
  const heightClasses = {
    sm: 'h-8',
    md: 'h-14',
    lg: 'h-18',
    xl: 'h-24',
  };

  const iconSizes = {
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-14 h-14',
    xl: 'w-16 h-16',
  };

  if (variant === 'icon') {
    return (
      <div
        onClick={onClick}
        className={`inline-flex items-center shrink-0 select-none ${
          onClick ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''
        } ${className}`}
      >
        {iconUrl && (
          <img
            src={iconUrl}
            alt="YUKU"
            className={`${iconSizes[size]} object-contain transition-opacity duration-150 ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
            loading="eager"
            onError={hideBrokenImage}
          />
        )}
      </div>
    );
  }

  if (inverted) {
    return (
      <div
        onClick={onClick}
        className={`inline-flex items-center select-none ${
          onClick ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''
        } ${className}`}
      >
        <div className="bg-white/95 rounded-2xl px-3.5 py-2 shadow-[0_12px_30px_-16px_rgba(15,23,42,0.38)] ring-1 ring-white/70 inline-flex items-center border border-white/80 backdrop-blur-xl">
          {(srcOverride || logoUrl) && (
            <img
              src={srcOverride || logoUrl}
              alt="YUKU — Real Friends. Real Moments."
              className={`${heightClasses[size]} w-auto object-contain block ${instant ? 'opacity-100 transition-none' : `transition-opacity duration-150 ${isLoaded ? 'opacity-100' : 'opacity-0'}`}`}
              loading="eager"
              onError={hideBrokenImage}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      className={`inline-flex items-center select-none ${
        onClick ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''
      } ${className}`}
    >
      {logoUrl && (
        <img
          src={logoUrl}
          alt="YUKU — Real Friends. Real Moments."
          className={`${heightClasses[size]} w-auto object-contain block transition-opacity duration-150 ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
          loading="eager"
          onError={hideBrokenImage}
        />
      )}
    </div>
  );
};
