import React from 'react';

export type YukuIconName =
  | 'home' | 'explore' | 'activity' | 'messages' | 'menu' | 'profile'
  | 'friends' | 'music' | 'camera' | 'game' | 'sports'
  | 'travel' | 'food' | 'art' | 'location' | 'booking'
  | 'payment' | 'shopping' | 'settings' | 'notification' | 'favorite' | 'professional' | 'event'
  | 'pets' | 'education' | 'vehicle'
  | 'close' | 'send' | 'calendar' | 'shield' | 'info' | 'check' | 'checkDouble'
  | 'alert' | 'clock' | 'star' | 'user' | 'image' | 'video' | 'mic' | 'play' | 'pause' | 'lock';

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
    explore: <><path d="M12 1.7a10.3 10.3 0 1 0 0 20.6 10.3 10.3 0 0 0 0-20.6Zm4.8 5.5-2.6 6.1-6.9 3.5 2.7-6.2 6.8-3.4Z"/><circle cx="12" cy="12" r="1.35" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    activity: <><path d="M6 2.2a1.6 1.6 0 0 1 3.2 0v1h5.6v-1a1.6 1.6 0 0 1 3.2 0v1h1.2A2.8 2.8 0 0 1 22 6v13.2a2.8 2.8 0 0 1-2.8 2.8H4.8A2.8 2.8 0 0 1 2 19.2V6a2.8 2.8 0 0 1 2.8-2.8H6v-1Zm-1 7v9.8c0 .5.4.9.9.9h12.2c.5 0 .9-.4.9-.9V9.2H5Z"/><path d="m12 10 1.2 2.3 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.3 1.2.4-2.6-1.9-1.8 2.6-.4L12 10Z"/></>,
    messages: <><path d="M3 4.5A3.5 3.5 0 0 1 6.5 1h11A3.5 3.5 0 0 1 21 4.5v9a3.5 3.5 0 0 1-3.5 3.5h-7l-5.2 4.1c-.9.7-2.3.1-2.3-1V4.5Z"/><circle cx="8" cy="9" r="1.25" fill={plain ? "#FFFFFF" : "#6819C8"}/><circle cx="12" cy="9" r="1.25" fill={plain ? "#FFFFFF" : "#6819C8"}/><circle cx="16" cy="9" r="1.25" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    menu: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    profile: <><circle cx="12" cy="7.2" r="4.3"/><path d="M3 20.3c.5-4 4.2-6.4 9-6.4s8.5 2.4 9 6.4c.1.9-.6 1.7-1.5 1.7h-15c-.9 0-1.6-.8-1.5-1.7Z"/></>,
    friends: <><circle cx="12" cy="7" r="3.5"/><circle cx="4.5" cy="9" r="2.4"/><circle cx="19.5" cy="9" r="2.4"/><path d="M5 20c.3-3.8 2.8-6 7-6s6.7 2.2 7 6c.1.8-.5 1.4-1.3 1.4H6.3C5.5 21.4 4.9 20.8 5 20ZM.7 19c.2-2.6 1.5-4.1 3.9-4.5.7-.1 1.4 0 2 .3-1.2 1.1-2 2.6-2.2 4.4H1.8c-.7 0-1.2-.1-1.1-.2Zm22.6 0c.1.1-.4.2-1.1.2h-2.6c-.2-1.8-1-3.3-2.2-4.4.6-.3 1.3-.4 2-.3 2.4.4 3.7 1.9 3.9 4.5Z"/></>,
    music: <><path d="M14.5 2.2v12.1a3.8 3.8 0 1 1-2.8-3.7V6l9-2.1v9.1a3.8 3.8 0 1 1-2.8-3.7V1.5l-3.4.7Z"/></>,
    camera: <><path d="M3 7h4l1.5-2h7L17 7h4v13H3z"/><circle cx="12" cy="13.5" r="4" fill={plain ? "#FFFFFF" : "#6819C8"}/><circle cx="12" cy="13.5" r="2.2"/><circle cx="18" cy="9.5" r="1"/></>,
    game: <><path d="M7 7.5h10a5 5 0 0 1 4.9 4l.8 4.2a3 3 0 0 1-4.9 2.8l-2-1.7H8.2l-2 1.7a3 3 0 0 1-4.9-2.8l.8-4.2a5 5 0 0 1 4.9-4Z" transform="translate(1 1) scale(.96)"/><path d="M8 10v5m-2.5-2.5h5" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="1.6" strokeLinecap="round"/>{dot(17, 10, 1.2)}{dot(19, 13, 1.2)}</>,
    sports: <><circle cx="12" cy="12" r="10"/><path d="M12 2v20M2 12h20M5 5c4 2 6 6 7 14M19 5c-4 2-6 6-7 14" fill="none" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="1.4" strokeLinecap="round"/></>,
    travel: <><path d="M12 22s8-7.3 8-13A8 8 0 0 0 4 9c0 5.7 8 13 8 13Z"/><circle cx="12" cy="9" r="2.8" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    food: <g transform="translate(12 12) scale(1.12) translate(-12 -12)"><><path d="M4 10h13v3.5a6.5 6.5 0 0 1-13 0V10Zm13 1h1.2a3 3 0 0 1 0 6H17M7 4v3m3.5-4v4m3.5-3v3M5 21h13" /><path d="M4 10h13v3.5a6.5 6.5 0 0 1-13 0V10Z" fill="currentColor"/></></g>,
    art: <><path d="M12 2C6.1 2 1.5 6.3 1.5 11.7c0 5.1 4 9.3 9 9.3h1.2c1.5 0 2.4-1.5 1.6-2.8-.8-1.2-.1-2.7 1.4-2.7h2.1c3.5 0 5.7-2.3 5.7-5.4C22.5 5.5 17.9 2 12 2Z"/><circle cx="7" cy="10" r="1.3" fill={plain ? "#FFFFFF" : "#6819C8"}/><circle cx="10" cy="6.5" r="1.3" fill={plain ? "#FFFFFF" : "#6819C8"}/><circle cx="15" cy="6.5" r="1.3" fill={plain ? "#FFFFFF" : "#6819C8"}/><circle cx="18" cy="10.5" r="1.3" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    location: <><path d="M12 22s8-7.3 8-13A8 8 0 0 0 4 9c0 5.7 8 13 8 13Z"/><circle cx="12" cy="9" r="2.8" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    booking: <><rect x="4" y="3" width="16" height="19" rx="3"/><path d="M8 8h8m-8 4h8m-8 4h5" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="1.5" strokeLinecap="round"/></>,
    payment: <><path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H20a2 2 0 0 1 2 2v2H6a3 3 0 0 0 0 6h16v5a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5.5Z"/><path d="M6 9h15v3H6a1.5 1.5 0 0 1 0-3Z"/><circle cx="17" cy="15.5" r="1.2" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    shopping: <g transform="translate(12 12) scale(1.14) translate(-12 -12)"><><path d="M5 8h14l1.2 12.1a1.7 1.7 0 0 1-1.7 1.9h-13a1.7 1.7 0 0 1-1.7-1.9L5 8Z"/><path d="M8 9V6.8a4 4 0 0 1 8 0V9" fill="none" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="1.8" strokeLinecap="round"/></></g>,
    settings: L(<><path d="M10 20H54M10 32H54M10 44H54" />{dot(22, 20, 5)}{dot(42, 32, 5)}{dot(28, 44, 5)}</>),
    notification: L(<><path d="M16 44V30a16 16 0 0 1 32 0v14l4 6H12Z" /><path d="M26 56Q32 62 38 56" /></>),
    favorite: <><path d="M12 21s-9.5-5.8-9.5-12A5.2 5.2 0 0 1 12 5.8 5.2 5.2 0 0 1 21.5 9c0 6.2-9.5 12-9.5 12Z"/></>,
    professional: <><rect x="3" y="8" width="18" height="13" rx="2.5"/><path d="M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" fill="none" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="1.7"/><path d="M3 13h18" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="1.5"/>{dot(12, 13, 1.4)}</>,
    pets: <><path d="M7 10.5c1.5 0 2.5-1.7 2.2-3.7C9 4.8 7.8 3.2 6.3 3.2S3.8 5 4.1 7c.3 2 1.4 3.5 2.9 3.5Zm10 0c1.5 0 2.6-1.5 2.9-3.5.3-2-.7-3.8-2.2-3.8s-2.7 1.6-2.9 3.6c-.3 2  .7 3.7 2.2 3.7ZM3.2 14.2c1.2-.9 2.7-.5 3.7.7l1.4 1.7c1 1.2 1.6 1.4 3.7 1.4s2.7-.2 3.7-1.4l1.4-1.7c1-1.2 2.5-1.6 3.7-.7 1.5 1.1 1.6 3.4.4 5-1 1.3-2.7 2-4.8 1.5-1.5-.3-2.8-.5-4.4-.5s-2.9.2-4.4.5c-2.1.5-3.8-.2-4.8-1.5-1.2-1.6-1.1-3.9.4-5Z"/></>,
    education: <><path d="M2 5.5C5.8 4 9.5 4.5 12 6.5v14C9.5 18.5 5.8 18 2 19.5v-14Zm20 0c-3.8-1.5-7.5-1-10 1v14c2.5-2 6.2-2.5 10-1v-14Z"/></>,
    event: <g transform="translate(12 12) scale(1.14) translate(-12 -12)"><><path d="M4 5h16v3a3 3 0 0 0 0 6v3H4v-3a3 3 0 0 0 0-6V5Z"/><path d="M14 7v8" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="1.3" strokeDasharray="1 2"/>{dot(9, 10, 1.5)}</></g>,
    vehicle: <><path d="m4.2 10 1.5-4.2A2.7 2.7 0 0 1 8.2 4h7.6a2.7 2.7 0 0 1 2.5 1.8l1.5 4.2 1.3 1.1c.6.5.9 1.2.9 2v4.2c0 .9-.7 1.6-1.6 1.6h-.8v1a1.6 1.6 0 0 1-3.2 0v-1H7.6v1a1.6 1.6 0 0 1-3.2 0v-1h-.8A1.6 1.6 0 0 1 2 17.3v-4.2c0-.8.3-1.5.9-2L4.2 10Zm1.8-.3h12l-1.1-3.1a.8.8 0 0 0-.8-.6H7.9a.8.8 0 0 0-.8.6L6 9.7Z"/><circle cx="6.5" cy="14.5" r="1.3" fill={plain ? "#FFFFFF" : "#6819C8"}/><circle cx="17.5" cy="14.5" r="1.3" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    close: <><path d="M5 3.6 12 10.6l7-7a1.8 1.8 0 0 1 2.5 2.5l-7 7 7 7a1.8 1.8 0 0 1-2.5 2.5l-7-7-7 7a1.8 1.8 0 0 1-2.5-2.5l7-7-7-7A1.8 1.8 0 0 1 5 3.6Z"/></>,
    send: <><path d="m2.3 3.1 19.1 8a1 1 0 0 1 0 1.8l-19.1 8a1 1 0 0 1-1.3-1.2l2-6.1 9-1.7-9-1.7-2-5.9a1 1 0 0 1 1.3-1.2Z"/></>,
    calendar: <><path d="M6 2a1.5 1.5 0 0 1 3 0v1h6V2a1.5 1.5 0 0 1 3 0v1h1a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h1V2Zm-1 7v9h14V9H5Z"/><path d="m9 13 2 2 4-4" fill="none" stroke="#6819C8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></>,
    shield: <><path d="M12 2 21 5v6c0 5.5-3.8 9.2-9 11-5.2-1.8-9-5.5-9-11V5l9-3Z"/><path d="m8 11.8 2.6 2.6 5.5-5.5" fill="none" stroke="#6819C8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>,
    info: <><circle cx="12" cy="12" r="10"/><path d="M12 10.5v6" fill="none" stroke={plain ? "#FFFFFF" : "#6819C8"} strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="7" r="1.2" fill={plain ? "#FFFFFF" : "#6819C8"}/></>,
    check: <><path d="m3 12.5 5.5 5.2L21 5.5l-2.2-2.2L8.5 13.6l-3.3-3.2L3 12.5Z"/></>,
    checkDouble: <><path d="m1.5 12.5 4.2 4 2-2-4.2-4-2 2Zm5.2 0 2.5 2.4L20.8 3.5l-2.1-2.1L8.9 11.2l-2.2-2.1-2 2 2 1.4Zm4.1 4 2.1 2.1L23 8.5l-2.1-2.1-8 8-2.1-2.1-2 2Z"/></>,
    alert: <><path d="M12 2 1.8 20a1.4 1.4 0 0 0 1.2 2h18a1.4 1.4 0 0 0 1.2-2L12 2Z"/><path d="M12 8v6" stroke="#6819C8" strokeWidth="2.2" strokeLinecap="round"/><circle cx="12" cy="17.5" r="1.2" fill="#6819C8"/></>,
    clock: <><path d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21Zm1.5 5v5l3.5 2.2-1.5 2.3-5-3.2V6.5h3Z"/></>,
    star: <><path d="m12 1.8 3.1 6.3 7 .0-5 4.9 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5-4.9 7-.0L12 1.8Z"/></>,
    user: <><circle cx="12" cy="7.2" r="4.2"/><path d="M3 20c.4-4 3.8-6.2 9-6.2s8.6 2.2 9 6.2c.1 1-.6 1.8-1.6 1.8H4.6c-1 0-1.7-.8-1.6-1.8Z"/></>,
    image: <><rect x="2" y="3" width="20" height="18" rx="3"/><circle cx="8" cy="9" r="2" fill="#6819C8"/><path d="m4 18 5-5 3 3 3-4 5 6H4Z" fill="#6819C8"/></>,
    video: <><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3v-4Z"/></>,
    mic: <><rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 11a7 7 0 0 0 14 0h-2a5 5 0 0 1-10 0H5Zm6 7v4h2v-4h-2Z"/></>,
    play: <><path d="M6 3.5a1.8 1.8 0 0 1 2.7-1.6l12 8.3a2.1 2.1 0 0 1 0 3.6l-12 8.3A1.8 1.8 0 0 1 6 20.5v-17Z"/></>,
    pause: <><rect x="4" y="3" width="6" height="18" rx="2"/><rect x="14" y="3" width="6" height="18" rx="2"/></>,
    lock: <><rect x="4" y="10" width="16" height="12" rx="2.5"/><path d="M8 10V7a4 4 0 1 1 8 0v3h-2V7a2 2 0 1 0-4 0v3H8Z"/></>,
  };
  return <svg viewBox="0 0 24 24" className={`yuku-icon ${className}`} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title} focusable="false" {...common}>{!plain && <rect x="1" y="1" width="22" height="22" rx="7" fill={plain ? "#FFFFFF" : "#6819C8"} />}{glyphs[name]}</svg>;
};


export type YukuCategoryIconName =
  | 'learning' | 'shopping' | 'gaming' | 'travel' | 'creative'
  | 'event' | 'food' | 'sports' | 'conversation' | 'all';

/** Dedicated category pictograms: one solid, rounded visual family for all nine activities. */
export const YukuCategoryIcon: React.FC<{
  name: YukuCategoryIconName;
  className?: string;
  title?: string;
  monochrome?: boolean;
}> = ({ name, className = 'h-6 w-6', title, monochrome = false }) => {
  const glyphs: Record<YukuCategoryIconName, React.ReactNode> = {
    learning: <g fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6.2C9.4 4.3 5.8 4 2.8 5.2v13.1c3.2-1.1 6.4-.8 9.2 1.2 2.8-2 6-2.3 9.2-1.2V5.2C18.2 4 14.6 4.3 12 6.2Z"/><path d="M12 6.2v13.3M5.5 8.7c1.7-.4 3.1-.1 4.4.6M5.5 12c1.7-.4 3.1-.1 4.4.6m4.2-3.3c1.3-.7 2.7-1 4.4-.6m-4.4 3.9c1.3-.7 2.7-1 4.4-.6"/><path d="m17.8 2.8.7 1.5 1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7.7-1.5Z"/></g>,
    shopping: <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5.2 8.2h13.6l1.1 11.1a1.7 1.7 0 0 1-1.7 1.9H5.8a1.7 1.7 0 0 1-1.7-1.9L5.2 8.2Z"/><path d="M8.1 9V6.7a3.9 3.9 0 0 1 7.8 0V9"/><path d="M8 12.3h.1m7.8 0h.1M9 16.1c1.7 1.3 4.3 1.3 6 0"/><path d="m18.3 3.1.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5.5-1.2Z"/></g>,
    gaming: <g fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="M7.1 7.3h9.8a4.6 4.6 0 0 1 4.5 3.8l.9 4.7a2.8 2.8 0 0 1-4.5 2.7l-2.1-1.8H8.3l-2.1 1.8a2.8 2.8 0 0 1-4.5-2.7l.9-4.7a4.6 4.6 0 0 1 4.5-3.8Z"/><path d="M7.3 10.7v4.2m-2.1-2.1h4.2"/><circle cx="16.6" cy="11.2" r="1"/><circle cx="18.7" cy="13.8" r="1"/><path d="m8 7.2 1-2m7 2-1-2"/></g>,
    travel: <g fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d="m3.2 6.1 5.7-2.2 6.2 2.2 5.7-2.2v14.1l-5.7 2.2-6.2-2.2-5.7 2.2V6.1Z"/><path d="M8.9 3.9V18m6.2-11.9V20"/><path d="M11.8 8.1c-1.5 0-2.7 1.2-2.7 2.7 0 2.1 2.7 4.7 2.7 4.7s2.7-2.6 2.7-4.7c0-1.5-1.2-2.7-2.7-2.7Z"/><circle cx="11.8" cy="10.8" r=".8" fill="currentColor" stroke="none"/></g>,
    creative: <g fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="12" cy="12" r="4.1"/><circle cx="12" cy="12" r="1.8"/><path d="m6.2 8.1.1.1m11.4-.1.1.1M5.2 16.7l2.3-2.2 2 1.7 2.4-2.1 2.1 1.8 2-1.7 2.8 2.5"/><path d="m18.5 2 .5 1.2 1.2.5-1.2.5-.5 1.2L18 4.2l-1.2-.5 1.2-.5.5-1.2Z"/></g>,
    event: <g fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><rect x="3.2" y="4.5" width="17.6" height="16.2" rx="2.2"/><path d="M7.5 2.8v3.4m9-3.4v3.4M3.5 8.4h17"/><path d="m12 11.1.8 1.6 1.8.3-1.3 1.3.3 1.8-1.6-.8-1.6.8.3-1.8-1.3-1.3 1.8-.3.8-1.6Z"/><path d="M6.5 17.8h3"/></g>,
    food: <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4.2 10.2h12.9v3.1a6.45 6.45 0 0 1-12.9 0v-3.1Z"/><path d="M17.1 11.2h1.1a2.8 2.8 0 0 1 0 5.6h-1.4M5.2 21h13.2"/><path d="M7.1 6.6c-.8-.9.7-1.3 0-2.4m3.5 2.4c-.8-.9.7-1.3 0-2.4m3.5 2.4c-.8-.9.7-1.3 0-2.4"/></g>,
    sports: <g fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9.3"/><path d="m12 2.7 2.3 4.1 4.6.8 2.4 4.4-3.2 3.5-.1 4.3M12 2.7 9.7 6.8l-4.6.8-2.4 4.4 3.2 3.5.1 4.3M9.7 6.8 12 12l-6.1 3.5m8.4-3.5 6.1 3.5M12 12v9.3"/></g>,
    all: <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="7" r="2.5"/><circle cx="5.2" cy="9" r="1.9"/><circle cx="18.8" cy="9" r="1.9"/><path d="M7.2 19.5c.2-3.2 1.8-5.2 4.8-5.2s4.6 2 4.8 5.2M1.8 18c.2-2.4 1.2-3.8 3.4-4.1 1-.2 1.9.1 2.6.6M22.2 18c-.2-2.4-1.2-3.8-3.4-4.1-1-.2-1.9.1-2.6.6"/></g>,
    conversation: <g fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d="M3.1 5.2A2.2 2.2 0 0 1 5.3 3h11.4a2.2 2.2 0 0 1 2.2 2.2v6.4a2.2 2.2 0 0 1-2.2 2.2H9.8l-4.4 3c-.8.5-1.8 0-1.8-.9v-2.2a2.2 2.2 0 0 1-.5-1.4V5.2Z"/><path d="M8 17h7.3l3.4 2.4c.8.5 1.8 0 1.8-.9v-1.7a2.2 2.2 0 0 0 1-1.8v-4.2"/><circle cx="8" cy="8.7" r=".8" fill="currentColor"/><circle cx="12" cy="8.7" r=".8" fill="currentColor"/><circle cx="16" cy="8.7" r=".8" fill="currentColor"/><path d="m8 17 1.4-1.2"/></g>,
  };
  return <svg viewBox="0 0 24 24" className={`yuku-icon ${className}`} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false" fill="currentColor" style={monochrome ? { filter: 'brightness(0) invert(1)' } : undefined}>{glyphs[name]}</svg>;
};
