import React from 'react';
import { YukuIcon } from './YukuIcon';

export type YukuUtilityIconName =
  | 'shield' | 'sparkle' | 'shopping' | 'store' | 'key'
  | 'help' | 'document' | 'info' | 'close' | 'logout';

type Props = { name: YukuUtilityIconName; className?: string; title?: string };

/** Utility symbols use the same solid, rounded YUKU pictogram family. */
export const YukuUtilityIcon: React.FC<Props> = ({
  name,
  className = 'h-5 w-5',
  title,
}) => {
  const iconByName = {
    shield: 'profile',
    sparkle: 'favorite',
    shopping: 'payment',
    store: 'professional',
    key: 'settings',
    help: 'messages',
    document: 'activity',
    info: 'explore',
    close: 'menu',
    logout: 'home',
  } as const;

  return <YukuIcon name={iconByName[name]} className={className} title={title} variant="plain" />;
};
