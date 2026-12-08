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
}) => {
  const useMascot = isAndroidNative && hasActivityCategoryMascot(categoryKey);

  return (
    <span
      className={`yuku-activity-icon yuku-activity-icon--${categoryKey} relative flex h-[39px] w-[39px] shrink-0 items-center justify-center rounded-[13px] border border-[#ECE7F2] bg-white text-[#6819C8] shadow-[0_4px_10px_rgba(35,10,61,0.14)]${useMascot ? ' yuku-activity-icon--mascot' : ''}`}
      aria-hidden="true"
    >
      {useMascot
        ? renderActivityCategoryMascot(categoryKey, 'h-[30px] w-[30px] object-contain')
        : renderActivityCategoryIcon(iconName, title, 'h-[22px] w-[22px]', categoryKey)}
    </span>
  );
};
