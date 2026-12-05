import React from 'react';
import {
  YukuCategoryIcon as SharedYukuCategoryIcon,
  type YukuCategoryIconName as SharedYukuCategoryIconName,
} from './YukuIcon';

export type YukuCategoryIconName =
  | 'education' | 'shopping' | 'game' | 'travel' | 'creative'
  | 'event' | 'food' | 'sports' | 'friends';

type Props = { name: YukuCategoryIconName; className?: string; title?: string };

/** Backward-compatible names routed through the shared solid YUKU icon family. */
const iconNameMap: Record<YukuCategoryIconName, SharedYukuCategoryIconName> = {
  education: 'learning',
  shopping: 'shopping',
  game: 'gaming',
  travel: 'travel',
  creative: 'creative',
  event: 'event',
  food: 'food',
  sports: 'sports',
  friends: 'conversation',
};

export const YukuCategoryIcon: React.FC<Props> = ({ name, className = 'h-6 w-6', title }) => (
  <SharedYukuCategoryIcon name={iconNameMap[name]} className={className} title={title} />
);
