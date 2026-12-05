import React from 'react';

export type YukuIconName =
  | 'home' | 'explore' | 'activity' | 'messages' | 'menu' | 'profile'
  | 'friends' | 'music' | 'camera' | 'game' | 'sports'
  | 'travel' | 'food' | 'art' | 'location' | 'booking'
  | 'payment' | 'shopping' | 'settings' | 'notification' | 'favorite' | 'professional' | 'event'
  | 'pets' | 'education' | 'vehicle';

type Props = { name: YukuIconName; className?: string; title?: string; variant?: 'tile' | 'plain' };

/**
 * YUKU pictograms. Navbar/people/chat glyphs stay solid; category and utility glyphs
 * use L(): thick rounded strokes on a 64x64 grid scaled into the 24x24 viewBox.
 */
export const YukuIcon: React.FC<Props> = ({ name, className = 'h-6 w-6', title, variant = 'tile' }) => {
  const plain = variant === 'plain';
  const common = { fill: plain ? 'currentColor' as const : '#FFFFFF' as const };
  const fg = plain ? 'currentColor' : '#FFFFFF';
  const L = (children: React.ReactNode) => (
    <g transform="translate(2 2) scale(0.3125)" fill="none" stroke={fg} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">{children}</g>
  );
  const dot = (cx: number, cy: number, r = 2.6) => <circle cx={cx} cy={cy} r={r} fill={fg} stroke="none" />;
  const glyphs: Record<YukuIconName, React.ReactNode> = {
    home: <><path d="M2.8 10.6 11 3.8a1.6 1.6 0 0 1 2 0l8.2 6.8a1.4 1.4 0 0 1-1.8 2.1l-.9-.7v7.1a1.7 1.7 0 0 1-1.7 1.7h-3.2v-5.5H10v5.5H6.8a1.7 1.7 0 0 1-1.7-1.7V12l-.5.6a1.4 1.4 0 1 1-1.8-2Z"/></>,
    explore: <><path d="M12 1.7a10.3 10.3 0 1 0 0 20.6 10.3 10.3 0 0 0 0-20.6Zm4.8 5.5-2.6 6.1-6.9 3.5 2.7-6.2 6.8-3.4Z"/><circle cx="12" cy="12" r="1.35" fill={plain ? "#FFFFFF" : "#6C1CC9"}/></>,
    activity: <><path d="M6 2.2a1.6 1.6 0 0 1 3.2 0v1h5.6v-1a1.6 1.6 0 0 1 3.2 0v1h1.2A2.8 2.8 0 0 1 22 6v13.2a2.8 2.8 0 0 1-2.8 2.8H4.8A2.8 2.8 0 0 1 2 19.2V6a2.8 2.8 0 0 1 2.8-2.8H6v-1Zm-1 7v9.8c0 .5.4.9.9.9h12.2c.5 0 .9-.4.9-.9V9.2H5Z"/><path d="m12 10 1.2 2.3 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.3 1.2.4-2.6-1.9-1.8 2.6-.4L12 10Z"/></>,
    messages: <><path d="M3 4.5A3.5 3.5 0 0 1 6.5 1h11A3.5 3.5 0 0 1 21 4.5v9a3.5 3.5 0 0 1-3.5 3.5h-7l-5.2 4.1c-.9.7-2.3.1-2.3-1V4.5Z"/><circle cx="8" cy="9" r="1.25" fill={plain ? "#FFFFFF" : "#6C1CC9"}/><circle cx="12" cy="9" r="1.25" fill={plain ? "#FFFFFF" : "#6C1CC9"}/><circle cx="16" cy="9" r="1.25" fill={plain ? "#FFFFFF" : "#6C1CC9"}/></>,
    menu: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    profile: <><circle cx="12" cy="7.2" r="4.3"/><path d="M3 20.3c.5-4 4.2-6.4 9-6.4s8.5 2.4 9 6.4c.1.9-.6 1.7-1.5 1.7h-15c-.9 0-1.6-.8-1.5-1.7Z"/></>,
    friends: <><circle cx="12" cy="7" r="3.5"/><circle cx="4.5" cy="9" r="2.4"/><circle cx="19.5" cy="9" r="2.4"/><path d="M5 20c.3-3.8 2.8-6 7-6s6.7 2.2 7 6c.1.8-.5 1.4-1.3 1.4H6.3C5.5 21.4 4.9 20.8 5 20ZM.7 19c.2-2.6 1.5-4.1 3.9-4.5.7-.1 1.4 0 2 .3-1.2 1.1-2 2.6-2.2 4.4H1.8c-.7 0-1.2-.1-1.1-.2Zm22.6 0c.1.1-.4.2-1.1.2h-2.6c-.2-1.8-1-3.3-2.2-4.4.6-.3 1.3-.4 2-.3 2.4.4 3.7 1.9 3.9 4.5Z"/></>,
    music: <><path d="M14.5 2.2v12.1a3.8 3.8 0 1 1-2.8-3.7V6l9-2.1v9.1a3.8 3.8 0 1 1-2.8-3.7V1.5l-3.4.7Z"/></>,
    camera: L(<><rect x="8" y="16" width="48" height="36" rx="10" /><circle cx="32" cy="34" r="9" />{dot(47, 25, 2.5)}</>),
    game: L(<><rect x="6" y="18" width="52" height="30" rx="15" /><path d="M22 27v12M16 33h12" />{dot(42, 30, 2.5)}{dot(48, 37, 2.5)}</>),
    sports: L(<><circle cx="32" cy="32" r="22" /><path d="M32 10V54M10 32H54M17 17Q28 32 17 47M47 17Q36 32 47 47" /></>),
    travel: L(<><path d="M32 58C20 44 14 36 14 26a18 18 0 0 1 36 0c0 10-6 18-18 32Z" />{dot(32, 26, 6)}</>),
    food: L(<><path d="M12 24H44V38a14 14 0 0 1-14 14H26a14 14 0 0 1-14-14Z" /><path d="M44 28h4a7 7 0 0 1 0 14h-5" /><path d="M20 8v8M28 8v8M36 8v8" /></>),
    art: <><path d="M12 2C6.1 2 1.5 6.3 1.5 11.7c0 5.1 4 9.3 9 9.3h1.2c1.5 0 2.4-1.5 1.6-2.8-.8-1.2-.1-2.7 1.4-2.7h2.1c3.5 0 5.7-2.3 5.7-5.4C22.5 5.5 17.9 2 12 2Z"/><circle cx="7" cy="10" r="1.3" fill={plain ? "#FFFFFF" : "#6C1CC9"}/><circle cx="10" cy="6.5" r="1.3" fill={plain ? "#FFFFFF" : "#6C1CC9"}/><circle cx="15" cy="6.5" r="1.3" fill={plain ? "#FFFFFF" : "#6C1CC9"}/><circle cx="18" cy="10.5" r="1.3" fill={plain ? "#FFFFFF" : "#6C1CC9"}/></>,
    location: <><path d="M12 22s8-7.3 8-13A8 8 0 0 0 4 9c0 5.7 8 13 8 13Z"/><circle cx="12" cy="9" r="2.8" fill={plain ? "#FFFFFF" : "#6C1CC9"}/></>,
    booking: L(<><rect x="14" y="8" width="36" height="48" rx="9" /><path d="M24 24H40M24 34H40M24 44H32" /></>),
    payment: <><path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H20a2 2 0 0 1 2 2v2H6a3 3 0 0 0 0 6h16v5a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5.5Z"/><path d="M6 9h15v3H6a1.5 1.5 0 0 1 0-3Z"/><circle cx="17" cy="15.5" r="1.2" fill={plain ? "#FFFFFF" : "#6C1CC9"}/></>,
    shopping: L(<><rect x="10" y="22" width="44" height="34" rx="9" /><path d="M22 30V20a10 10 0 0 1 20 0v10" /><path d="M24 40Q32 48 40 40" /></>),
    settings: L(<><path d="M10 20H54M10 32H54M10 44H54" />{dot(22, 20, 5)}{dot(42, 32, 5)}{dot(28, 44, 5)}</>),
    notification: L(<><path d="M16 44V30a16 16 0 0 1 32 0v14l4 6H12Z" /><path d="M26 56Q32 62 38 56" /></>),
    favorite: <><path d="M12 21s-9.5-5.8-9.5-12A5.2 5.2 0 0 1 12 5.8 5.2 5.2 0 0 1 21.5 9c0 6.2-9.5 12-9.5 12Z"/></>,
    professional: L(<><rect x="8" y="22" width="48" height="32" rx="9" /><path d="M24 22V16a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v6M8 36H56" />{dot(32, 36, 3.5)}</>),
    pets: <><path d="M7 10.5c1.5 0 2.5-1.7 2.2-3.7C9 4.8 7.8 3.2 6.3 3.2S3.8 5 4.1 7c.3 2 1.4 3.5 2.9 3.5Zm10 0c1.5 0 2.6-1.5 2.9-3.5.3-2-.7-3.8-2.2-3.8s-2.7 1.6-2.9 3.6c-.3 2  .7 3.7 2.2 3.7ZM3.2 14.2c1.2-.9 2.7-.5 3.7.7l1.4 1.7c1 1.2 1.6 1.4 3.7 1.4s2.7-.2 3.7-1.4l1.4-1.7c1-1.2 2.5-1.6 3.7-.7 1.5 1.1 1.6 3.4.4 5-1 1.3-2.7 2-4.8 1.5-1.5-.3-2.8-.5-4.4-.5s-2.9.2-4.4.5c-2.1.5-3.8-.2-4.8-1.5-1.2-1.6-1.1-3.9.4-5Z"/></>,
    education: L(<><path d="M32 18C26 12 16 12 8 14V48c8-2 18-2 24 4 6-6 16-6 24-4V14c-8-2-18-2-24 4Z" /><path d="M32 18V52" /></>),
    event: L(<><path d="M8 18H56V28a6 6 0 0 0 0 12V50H8V40a6 6 0 0 0 0-12Z" /><path d="M38 24V44" strokeDasharray="0.1 7" />{dot(22, 34, 4)}</>),
    vehicle: <><path d="m4.2 10 1.5-4.2A2.7 2.7 0 0 1 8.2 4h7.6a2.7 2.7 0 0 1 2.5 1.8l1.5 4.2 1.3 1.1c.6.5.9 1.2.9 2v4.2c0 .9-.7 1.6-1.6 1.6h-.8v1a1.6 1.6 0 0 1-3.2 0v-1H7.6v1a1.6 1.6 0 0 1-3.2 0v-1h-.8A1.6 1.6 0 0 1 2 17.3v-4.2c0-.8.3-1.5.9-2L4.2 10Zm1.8-.3h12l-1.1-3.1a.8.8 0 0 0-.8-.6H7.9a.8.8 0 0 0-.8.6L6 9.7Z"/><circle cx="6.5" cy="14.5" r="1.3" fill={plain ? "#FFFFFF" : "#6C1CC9"}/><circle cx="17.5" cy="14.5" r="1.3" fill={plain ? "#FFFFFF" : "#6C1CC9"}/></>,
  };
  return <svg viewBox="0 0 24 24" className={`yuku-icon ${className}`} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title} focusable="false" {...common}>{!plain && <rect x="1" y="1" width="22" height="22" rx="7" fill={plain ? "#FFFFFF" : "#6C1CC9"} />}{glyphs[name]}</svg>;
};


export type YukuCategoryIconName =
  | 'learning' | 'shopping' | 'gaming' | 'travel' | 'creative'
  | 'event' | 'food' | 'sports' | 'conversation';

/** Dedicated category pictograms: one solid, rounded visual family for all nine activities. */
export const YukuCategoryIcon: React.FC<{
  name: YukuCategoryIconName;
  className?: string;
  title?: string;
}> = ({ name, className = 'h-6 w-6', title }) => {
  const glyphs: Record<YukuCategoryIconName, React.ReactNode> = {
    learning: <><path d="M12 5.2C9.2 3.4 5.7 3.2 2.5 4.4v13.2c3.3-1.1 6.7-.9 9.5 1.1 2.8-2 6.2-2.2 9.5-1.1V4.4C18.3 3.2 14.8 3.4 12 5.2Z"/><path d="M12 5.2v13.5M5.2 8.1c1.6-.4 3-.2 4.3.4M14.5 8.5c1.3-.6 2.7-.8 4.3-.4" fill="none" stroke="white" strokeWidth="1.4" strokeLinecap="round"/></>,
    shopping: <><path d="M5 8h14l1.2 12.1a1.7 1.7 0 0 1-1.7 1.9h-13a1.7 1.7 0 0 1-1.7-1.9L5 8Z"/><path d="M8 9V6.8a4 4 0 0 1 8 0V9" fill="none" stroke="white" strokeWidth="1.7" strokeLinecap="round"/><path d="M9 13.2c1.7 1.5 4.3 1.5 6 0" fill="none" stroke="white" strokeWidth="1.35" strokeLinecap="round"/></>,
    gaming: <><path d="M7.1 7.2h9.8a4.6 4.6 0 0 1 4.5 3.8l1 5.1a2.8 2.8 0 0 1-4.6 2.6l-2.1-1.8H8.3l-2.1 1.8a2.8 2.8 0 0 1-4.6-2.6l1-5.1a4.6 4.6 0 0 1 4.5-3.8Z"/><path d="M7.2 11v4M5.2 13h4" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round"/><circle cx="16.8" cy="11.8" r="1.1" fill="white"/><circle cx="18.7" cy="14.6" r="1.1" fill="white"/></>,
    travel: <><path d="M12 22s8-7.1 8-13A8 8 0 0 0 4 9c0 5.9 8 13 8 13Z"/><circle cx="12" cy="9" r="3.2" fill="white"/></>,
    creative: <><path d="m14.2 3.1 1.1 3.1 3.1 1.1-3.1 1.1-1.1 3.1-1.1-3.1L10 7.3l3.1-1.1 1.1-3.1ZM6.1 11.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z"/><path d="m13.2 14.3 2.5-2.5a1.8 1.8 0 0 1 2.5 2.5l-6.8 6.8-3.5 1 1-3.5 4.3-4.3Z"/></>,
    event: <><path d="M4 5.2h16a1.8 1.8 0 0 1 1.8 1.8v2.2a2.8 2.8 0 0 0 0 5.6V17a1.8 1.8 0 0 1-1.8 1.8H4A1.8 1.8 0 0 1 2.2 17v-2.2a2.8 2.8 0 0 0 0-5.6V7A1.8 1.8 0 0 1 4 5.2Z"/><path d="M14.7 7.8v1.4m0 2v1.4m0 2v1.4" stroke="white" strokeWidth="1.45" strokeLinecap="round"/><circle cx="8.5" cy="12" r="2.1" fill="white"/></>,
    food: <><path d="M4 10h13v3.5a6.5 6.5 0 0 1-13 0V10Z"/><path d="M17 11h1.1a3 3 0 0 1 0 6H17M7 4.2v3M10.5 3v4.2M14 4.2v3M5 21h13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></>,
    sports: <><circle cx="12" cy="12" r="9.5"/><path d="M12 2.5v19M2.5 12h19M5.3 5.3c4 2.2 6.1 6.6 6.7 13.9M18.7 5.3c-4 2.2-6.1 6.6-6.7 13.9" fill="none" stroke="white" strokeWidth="1.35" strokeLinecap="round"/></>,
    conversation: <><path d="M4.1 4.2h15.8A2.1 2.1 0 0 1 22 6.3v9.1a2.1 2.1 0 0 1-2.1 2.1h-8.1l-5.1 3.3c-.9.6-2.1 0-2.1-1.1v-2.2a2.1 2.1 0 0 1-2.5-2.1V6.3a2.1 2.1 0 0 1 2-2.1Z"/><circle cx="8" cy="10.9" r="1.25" fill="white"/><circle cx="12" cy="10.9" r="1.25" fill="white"/><circle cx="16" cy="10.9" r="1.25" fill="white"/></>,
  };
  return <svg viewBox="0 0 24 24" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false" fill="currentColor">{glyphs[name]}</svg>;
};
