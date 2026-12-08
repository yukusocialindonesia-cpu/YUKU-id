import React from 'react';
import {
  hasActivityCategoryMascot,
  renderActivityCategoryIcon,
  renderActivityCategoryMascot,
} from '../../utils/activityCategoryIcons';

interface ActivityCategoryIconTileProps {
  categoryKey: string;
  iconName: string;
  title: string;
  isAndroidNative: boolean;
  variant?: 'home' | 'explore';
}

/**
 * Shared category icon tile used by Beranda and Jelajah.
 * Keeps the white rounded tile, purple pictogram, and icon sizing identical.
 */
export const ActivityCategoryIconTile: React.FC<ActivityCategoryIconTileProps> = ({
  categoryKey,
  iconName,
  title,
  isAndroidNative,
  variant = 'home',
}) => {
  const useMascot = isAndroidNative && hasActivityCategoryMascot(categoryKey);

  const tileClassName = variant === 'explore'
    ? 'relative flex h-[39px] w-[39px] shrink-0 items-center justify-center rounded-[13px] border border-[#ECE7F2] bg-white text-[#6819C8] shadow-[0_4px_10px_rgba(35,10,61,0.14)]'
    : 'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#ECE7F2] bg-white text-[#6819C8]';
  const pictogramClassName = variant === 'explore' ? 'h-[22px] w-[22px]' : 'h-6 w-6';

  return (
    <span
      className={`yuku-activity-icon yuku-activity-icon--${categoryKey} ${tileClassName}${useMascot ? ' yuku-activity-icon--mascot' : ''}`}
      aria-hidden="true"
    >
      {useMascot
        ? renderActivityCategoryMascot(categoryKey, variant === 'explore' ? 'h-[30px] w-[30px] object-contain' : 'h-6 w-6 object-contain')
        : renderActivityCategoryIcon(iconName, title, pictogramClassName, categoryKey)}
    </span>
  );
};
