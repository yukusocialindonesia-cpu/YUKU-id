import React from 'react';

export type YukuUtilityIconName =
  | 'shield' | 'sparkle' | 'shopping' | 'store' | 'key'
  | 'help' | 'document' | 'info' | 'close' | 'logout';

type Props = {
  name: YukuUtilityIconName;
  className?: string;
  title?: string;
};

/** Filled utility pictograms matching the rounded YUKU icon family. */
export const YukuUtilityIcon: React.FC<Props> = ({
  name,
  className = 'h-5 w-5',
  title,
}) => {
  const glyphs: Record<YukuUtilityIconName, React.ReactNode> = {
    shield: <><path d="M12 2.2 21 5.5v5.8c0 5.1-3.5 8.8-9 10.8-5.5-2-9-5.7-9-10.8V5.5l9-3.3Z"/><path d="m8 11.8 2.5 2.5 5.5-5.5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>,
    sparkle: <><path d="m12 2 2.3 6.1L20.5 10l-6.2 2.1L12 18.5l-2.3-6.4L3.5 10l6.2-1.9L12 2Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/></>,
    shopping: <><path d="M5 8h14l1.4 12H3.6L5 8Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round"/></>,
    store: <><path d="M3 9.5 5 3h14l2 6.5a2.5 2.5 0 0 1-4.5 1.5 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 9.5Z"/><path d="M5 12v9h14v-9M9 21v-5h6v5" fill="none" stroke="white" strokeWidth="2" strokeLinejoin="round"/></>,
    key: <><path d="M14.5 3a6.5 6.5 0 1 0 5.8 9.4L23 15v3h-3v3h-4l-2.4-2.4a6.5 6.5 0 0 0 .9-3.1 6.5 6.5 0 0 0 0-13Z"/><circle cx="8" cy="9.5" r="1.5" fill="white"/></>,
    help: <><circle cx="12" cy="12" r="10"/><path d="M9.6 9a2.5 2.5 0 1 1 4.4 1.6c-1.2 1.2-2 1.5-2 3" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="17.5" r="1" fill="white"/></>,
    document: <><path d="M6 2.5h8l5 5V21a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 21V4a1.5 1.5 0 0 1 1-1.5Z"/><path d="M14 2.8V8h5M8.5 12h7M8.5 16h7" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></>,
    info: <><circle cx="12" cy="12" r="10"/><path d="M12 10.5v6" stroke="white" strokeWidth="2.2" strokeLinecap="round"/><circle cx="12" cy="7" r="1.2" fill="white"/></>,
    close: <><circle cx="12" cy="12" r="10"/><path d="m8 8 8 8m0-8-8 8" stroke="white" strokeWidth="2.2" strokeLinecap="round"/></>,
    logout: <><path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5v-3H6V6h4V3Z"/><path d="M14 7 19 12l-5 5v-3H9v-4h5V7Z"/></>,
  };

  return (
    <svg
      viewBox="0 0 24 24"
      className={`yuku-icon yuku-utility-icon ${className}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      fill="currentColor"
    >
      {glyphs[name]}
    </svg>
  );
};
