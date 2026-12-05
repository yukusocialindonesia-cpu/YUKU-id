import React from 'react';

export type YukuIconName =
  | 'home' | 'explore' | 'activity' | 'messages' | 'menu' | 'profile'
  | 'friends' | 'music' | 'camera' | 'game' | 'sports'
  | 'travel' | 'food' | 'art' | 'location' | 'booking'
  | 'payment' | 'settings' | 'notification' | 'favorite' | 'professional'
  | 'close' | 'send' | 'calendar' | 'shield' | 'check' | 'checkDouble'
  | 'alert' | 'clock' | 'star' | 'user' | 'image' | 'video' | 'mic' | 'play' | 'pause' | 'lock';

type Props = { name: YukuIconName; className?: string; title?: string };

/** Original YUKU pictograms: a unified family of rounded, solid vector shapes. */
export const YukuIcon: React.FC<Props> = ({ name, className = 'h-6 w-6', title }) => {
  const common = { fill: '#FFFFFF' as const };
  const glyphs: Record<YukuIconName, React.ReactNode> = {
    home: <><path d="M2.8 10.6 11 3.8a1.6 1.6 0 0 1 2 0l8.2 6.8a1.4 1.4 0 0 1-1.8 2.1l-.9-.7v7.1a1.7 1.7 0 0 1-1.7 1.7h-3.2v-5.5H10v5.5H6.8a1.7 1.7 0 0 1-1.7-1.7V12l-.5.6a1.4 1.4 0 1 1-1.8-2Z"/></>,
    explore: <><path d="M12 1.7a10.3 10.3 0 1 0 0 20.6 10.3 10.3 0 0 0 0-20.6Zm4.8 5.5-2.6 6.1-6.9 3.5 2.7-6.2 6.8-3.4Z"/><circle cx="12" cy="12" r="1.35" fill="#7024C9"/></>,
    activity: <><path d="M6 2.2a1.6 1.6 0 0 1 3.2 0v1h5.6v-1a1.6 1.6 0 0 1 3.2 0v1h1.2A2.8 2.8 0 0 1 22 6v13.2a2.8 2.8 0 0 1-2.8 2.8H4.8A2.8 2.8 0 0 1 2 19.2V6a2.8 2.8 0 0 1 2.8-2.8H6v-1Zm-1 7v9.8c0 .5.4.9.9.9h12.2c.5 0 .9-.4.9-.9V9.2H5Z"/><path d="m12 10 1.2 2.3 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.3 1.2.4-2.6-1.9-1.8 2.6-.4L12 10Z"/></>,
    messages: <><path d="M3 4.5A3.5 3.5 0 0 1 6.5 1h11A3.5 3.5 0 0 1 21 4.5v9a3.5 3.5 0 0 1-3.5 3.5h-7l-5.2 4.1c-.9.7-2.3.1-2.3-1V4.5Z"/><circle cx="8" cy="9" r="1.25" fill="#7024C9"/><circle cx="12" cy="9" r="1.25" fill="#7024C9"/><circle cx="16" cy="9" r="1.25" fill="#7024C9"/></>,
    menu: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    profile: <><circle cx="12" cy="7.2" r="4.3"/><path d="M3 20.3c.5-4 4.2-6.4 9-6.4s8.5 2.4 9 6.4c.1.9-.6 1.7-1.5 1.7h-15c-.9 0-1.6-.8-1.5-1.7Z"/></>,
    friends: <><circle cx="12" cy="7" r="3.5"/><circle cx="4.5" cy="9" r="2.4"/><circle cx="19.5" cy="9" r="2.4"/><path d="M5 20c.3-3.8 2.8-6 7-6s6.7 2.2 7 6c.1.8-.5 1.4-1.3 1.4H6.3C5.5 21.4 4.9 20.8 5 20ZM.7 19c.2-2.6 1.5-4.1 3.9-4.5.7-.1 1.4 0 2 .3-1.2 1.1-2 2.6-2.2 4.4H1.8c-.7 0-1.2-.1-1.1-.2Zm22.6 0c.1.1-.4.2-1.1.2h-2.6c-.2-1.8-1-3.3-2.2-4.4.6-.3 1.3-.4 2-.3 2.4.4 3.7 1.9 3.9 4.5Z"/></>,
    music: <><path d="M14.5 2.2v12.1a3.8 3.8 0 1 1-2.8-3.7V6l9-2.1v9.1a3.8 3.8 0 1 1-2.8-3.7V1.5l-3.4.7Z"/></>,
    camera: <><path d="M8 3.2h8l1.5 2H20A2.5 2.5 0 0 1 22.5 7.7v11A2.5 2.5 0 0 1 20 21.2H4a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 4 5.2h2.5L8 3.2Z"/><circle cx="12" cy="13" r="4.2" fill="#7024C9"/><circle cx="12" cy="13" r="2.7" fill="#7024C9"/></>,
    game: <><path d="M7 5h10a4.5 4.5 0 0 1 4.4 3.6l1.1 6.2c.6 3.4-3.3 5.3-5.5 2.7l-2-2.3H9l-2 2.3c-2.2 2.6-6.1.7-5.5-2.7l1.1-6.2A4.5 4.5 0 0 1 7 5Z"/><path d="M7 8v5m-2.5-2.5h5" stroke="#7024C9" strokeWidth="1.8" strokeLinecap="round"/><circle cx="16.5" cy="10" r="1" fill="#7024C9"/><circle cx="18.5" cy="13" r="1" fill="#7024C9"/></>,
    sports: <><circle cx="12" cy="12" r="10.2"/><path d="m12 5 3.2 2.3-1.2 3.8h-4L8.8 7.3 12 5Zm-7 4.2 3.8 1.2 1.2 3.8-3 2.2-3.2-2.3L5 9.2Zm14 0 1.2 4.9-3.2 2.3-3-2.2 1.2-3.8L19 9.2Zm-10 9 3-2.2 3 2.2-1.1 3.3h-3.8L9 18.2Z" fill="#7024C9"/></>,
    travel: <><path d="m21.7 2.3-1.1 8.1-6.1 4.4 2.2 5.2-1.7 1.7-4-5.5-4.7 3.4-2.1-.3 2.8-5.1-5.4-4.1 1.7-1.7 7.1 2.2 4.4-6.1 8.1-2.2Z"/></>,
    food: <><path d="M5 2a1 1 0 0 1 1 1v5h1V3a1 1 0 0 1 2 0v5h1V3a1 1 0 0 1 2 0v5c0 2-1.2 3.3-3 3.8v9.1a1.8 1.8 0 0 1-3.6 0v-9.1C3.6 11.3 2.5 10 2.5 8V3a1 1 0 0 1 1-1H5Zm12.5 0c2.5 1.8 3.8 4.7 3.8 8.1v10.8a1.8 1.8 0 0 1-3.6 0v-6.4h-1.2V3.2c0-.8.4-1.2 1-1.2Z"/></>,
    art: <><path d="M12 2C6.1 2 1.5 6.3 1.5 11.7c0 5.1 4 9.3 9 9.3h1.2c1.5 0 2.4-1.5 1.6-2.8-.8-1.2-.1-2.7 1.4-2.7h2.1c3.5 0 5.7-2.3 5.7-5.4C22.5 5.5 17.9 2 12 2Z"/><circle cx="7" cy="10" r="1.3" fill="#7024C9"/><circle cx="10" cy="6.5" r="1.3" fill="#7024C9"/><circle cx="15" cy="6.5" r="1.3" fill="#7024C9"/><circle cx="18" cy="10.5" r="1.3" fill="#7024C9"/></>,
    location: <><path d="M12 22s8-7.3 8-13A8 8 0 0 0 4 9c0 5.7 8 13 8 13Z"/><circle cx="12" cy="9" r="2.8" fill="#7024C9"/></>,
    booking: <><path d="M6 2a1.5 1.5 0 0 1 3 0v1h6V2a1.5 1.5 0 0 1 3 0v1h1a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h1V2Zm-1 7v9h14V9H5Z"/><path d="m9 13 2 2 4-4" fill="none" stroke="#7024C9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>,
    payment: <><path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H20a2 2 0 0 1 2 2v2H6a3 3 0 0 0 0 6h16v5a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5.5Z"/><path d="M6 9h15v3H6a1.5 1.5 0 0 1 0-3Z"/><circle cx="17" cy="15.5" r="1.2" fill="#7024C9"/></>,
    settings: <><path d="m10 2-.5 2.1a8 8 0 0 0-1.7 1L5.7 4.2 3.5 8l1.7 1.5a8 8 0 0 0 0 2L3.5 13l2.2 3.8 2.1-.9a8 8 0 0 0 1.7 1L10 19h4l.5-2.1a8 8 0 0 0 1.7-1l2.1.9 2.2-3.8-1.7-1.5a8 8 0 0 0 0-2L20.5 8l-2.2-3.8-2.1.9a8 8 0 0 0-1.7-1L14 2h-4Z"/><circle cx="12" cy="10.5" r="3" fill="#7024C9"/></>,
    notification: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM9.5 21h5a2.5 2.5 0 0 1-5 0Z"/></>,
    favorite: <><path d="M12 21s-9.5-5.8-9.5-12A5.2 5.2 0 0 1 12 5.8 5.2 5.2 0 0 1 21.5 9c0 6.2-9.5 12-9.5 12Z"/></>,
    professional: <><path d="M8 3h8a2 2 0 0 1 2 2v2h2a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a2 2 0 0 1 2-2h2V5a2 2 0 0 1 2-2Zm1 4h6V5h-6v2Z"/><path d="M2 11h20v3H2z" fill="#7024C9"/></>,
    close: <><path d="M5 3.6 12 10.6l7-7a1.8 1.8 0 0 1 2.5 2.5l-7 7 7 7a1.8 1.8 0 0 1-2.5 2.5l-7-7-7 7a1.8 1.8 0 0 1-2.5-2.5l7-7-7-7A1.8 1.8 0 0 1 5 3.6Z"/></>,
    send: <><path d="m2.3 3.1 19.1 8a1 1 0 0 1 0 1.8l-19.1 8a1 1 0 0 1-1.3-1.2l2-6.1 9-1.7-9-1.7-2-5.9a1 1 0 0 1 1.3-1.2Z"/></>,
    calendar: <><path d="M6 2a1.5 1.5 0 0 1 3 0v1h6V2a1.5 1.5 0 0 1 3 0v1h1a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h1V2Zm-1 7v9h14V9H5Z"/><path d="m9 13 2 2 4-4" fill="none" stroke="#7024C9" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></>,
    shield: <><path d="M12 2 21 5v6c0 5.5-3.8 9.2-9 11-5.2-1.8-9-5.5-9-11V5l9-3Z"/><path d="m8 11.8 2.6 2.6 5.5-5.5" fill="none" stroke="#7024C9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>,
    check: <><path d="m3 12.5 5.5 5.2L21 5.5l-2.2-2.2L8.5 13.6l-3.3-3.2L3 12.5Z"/></>,
    checkDouble: <><path d="m1.5 12.5 4.2 4 2-2-4.2-4-2 2Zm5.2 0 2.5 2.4L20.8 3.5l-2.1-2.1L8.9 11.2l-2.2-2.1-2 2 2 1.4Zm4.1 4 2.1 2.1L23 8.5l-2.1-2.1-8 8-2.1-2.1-2 2Z"/></>,
    alert: <><path d="M12 2 1.8 20a1.4 1.4 0 0 0 1.2 2h18a1.4 1.4 0 0 0 1.2-2L12 2Z"/><path d="M12 8v6" stroke="#7024C9" strokeWidth="2.2" strokeLinecap="round"/><circle cx="12" cy="17.5" r="1.2" fill="#7024C9"/></>,
    clock: <><path d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21Zm1.5 5v5l3.5 2.2-1.5 2.3-5-3.2V6.5h3Z"/></>,
    star: <><path d="m12 1.8 3.1 6.3 7 .0-5 4.9 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5-4.9 7-.0L12 1.8Z"/></>,
    user: <><circle cx="12" cy="7.2" r="4.2"/><path d="M3 20c.4-4 3.8-6.2 9-6.2s8.6 2.2 9 6.2c.1 1-.6 1.8-1.6 1.8H4.6c-1 0-1.7-.8-1.6-1.8Z"/></>,
    image: <><rect x="2" y="3" width="20" height="18" rx="3"/><circle cx="8" cy="9" r="2" fill="#7024C9"/><path d="m4 18 5-5 3 3 3-4 5 6H4Z" fill="#7024C9"/></>,
    video: <><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3v-4Z"/></>,
    mic: <><rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 11a7 7 0 0 0 14 0h-2a5 5 0 0 1-10 0H5Zm6 7v4h2v-4h-2Z"/></>,
    play: <><path d="M6 3.5a1.8 1.8 0 0 1 2.7-1.6l12 8.3a2.1 2.1 0 0 1 0 3.6l-12 8.3A1.8 1.8 0 0 1 6 20.5v-17Z"/></>,
    pause: <><rect x="4" y="3" width="6" height="18" rx="2"/><rect x="14" y="3" width="6" height="18" rx="2"/></>,
    lock: <><rect x="4" y="10" width="16" height="12" rx="2.5"/><path d="M8 10V7a4 4 0 1 1 8 0v3h-2V7a2 2 0 1 0-4 0v3H8Z"/></>,
  };
  return <svg viewBox="0 0 24 24" className={className} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title} focusable="false" {...common}><rect x="1" y="1" width="22" height="22" rx="7" fill="#7024C9" /><rect x="1" y="1" width="22" height="22" rx="7" fill="#7024C9" />{glyphs[name]}</svg>;
};
