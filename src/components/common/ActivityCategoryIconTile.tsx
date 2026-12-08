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

  const tileClassName = 'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#ECE7F2] bg-white text-[#6819C8]';
  const pictogramClassName = 'h-6 w-6';

  return (
    <span
      className={`yuku-activity-icon yuku-activity-icon--${categoryKey} ${tileClassName}${useMascot ? ' yuku-activity-icon--mascot' : ''}`}
      aria-hidden="true"
    >
      {useMascot
        ? renderActivityCategoryMascot(categoryKey, 'h-6 w-6 object-contain')
        : renderActivityCategoryIcon(iconName, title, pictogramClassName, categoryKey)}
    </span>
  );
};
