import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { YukuIcon } from './YukuIcon';
import { acquireBodyScrollLock } from '../../utils/bodyScrollLock';

interface PhotoLightboxProps {
  src: string;
  alt: string;
  className?: string;
  imageClassName?: string;
  lightboxImageClassName?: string;
  onError?: React.ReactEventHandler<HTMLImageElement>;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
}

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  src,
  alt,
  className = '',
  imageClassName = '',
  lightboxImageClassName = '',
  onError,
  referrerPolicy,
  loading = 'lazy',
  fetchPriority = 'auto',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseBodyScrollLock = acquireBodyScrollLock();
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        closeButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseBodyScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocusedElement?.isConnected) previouslyFocusedElement.focus();
    };
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={`Lihat foto: ${alt}`}
        className={`block cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2 ${className}`}
      >
        <img src={src} alt={alt} className={imageClassName} onError={onError} referrerPolicy={referrerPolicy} loading={loading} fetchPriority={fetchPriority} decoding="async" />
      </button>
      {isOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto: ${alt}`}
          className="yuku-photo-lightbox fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setIsOpen(false)}
        >
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Tutup foto"
            className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <YukuIcon name="close" className="h-5 w-5" variant="plain" />
          </button>
          <img
            src={src}
            alt={alt}
            onClick={(event) => event.stopPropagation()}
            className={`max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl ${lightboxImageClassName}`}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        </div>,
        document.body
      )}
    </>
  );
};
