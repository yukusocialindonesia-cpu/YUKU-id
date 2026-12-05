import React from 'react';

export type YukuCategoryIconName =
  | 'education' | 'shopping' | 'game' | 'travel' | 'creative'
  | 'event' | 'food' | 'sports' | 'friends';

const paths: Record<YukuCategoryIconName, React.ReactNode> = {
  education: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 6v14.5M8 7h8M8 11h7"/></>,
  shopping: <><path d="M5 8h14l1.2 12H3.8z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></>,
  game: <><path d="M7 7h10a4 4 0 0 1 3.9 3.2l.8 4.4a2.5 2.5 0 0 1-4.3 2.1l-1.7-1.8H8.3l-1.7 1.8a2.5 2.5 0 0 1-4.3-2.1l.8-4.4A4 4 0 0 1 7 7Z"/><path d="M7 10v4M5 12h4M15.5 11.2h.1M18 13.5h.1"/></>,
  travel: <><path d="M19.5 4.5c0 5.5-7.5 14-7.5 14s-7.5-8.5-7.5-14a7.5 7.5 0 0 1 15 0Z"/><circle cx="12" cy="4.5" r="2.3"/></>,
  creative: <><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3 1.8 1.8 0 0 1 1.4-3h1A3.9 3.9 0 0 0 21 10.8C21 6.5 17 3 12 3Z"/><path d="M7.5 10h.1M10 7.2h.1M14 7.2h.1M17 10h.1"/></>,
  event: <><rect x="4" y="5" width="16" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M4 9.5h16M12 12.5l1 2 2.2.3-1.6 1.6.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.6 2.2-.3z"/></>,
  food: <><path d="M5 3v6M8 3v6M11 3v6a3 3 0 0 1-3 3v9M8 12v9M17 3c-2 2-3 4.5-3 7v11M17 3v18"/></>,
  sports: <><path d="M4 8h16M4 16h16M8 4v16M16 4v16"/><circle cx="12" cy="12" r="9"/></>,
  friends: <><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19z"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17 13.5a4.2 4.2 0 0 1 3.5 4.2V19h-3"/></>,
};

type Props = { name: YukuCategoryIconName; className?: string; title?: string; variant?: 'default' | 'raised' };

/** One consistent nine-icon family: same rounded tile, white outline, stroke and proportions. */
export const YukuCategoryIcon: React.FC<Props> = ({ name, className = 'h-10 w-10', title, variant = 'default' }) => (
  <svg viewBox="0 0 24 24" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
    {variant === 'default' && <rect x="0.5" y="0.5" width="23" height="23" rx="7.5" fill="#6C1CC9" />}
    <g fill="none" stroke={variant === 'raised' ? "#6819C8" : "#FFFFFF"} strokeWidth={variant === 'raised' ? 2.25 : 1.75} strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </g>
  </svg>
);
