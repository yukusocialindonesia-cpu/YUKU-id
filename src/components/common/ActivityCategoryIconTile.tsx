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
  variant?: 'default' | 'home' | 'compact';
}

/**
 * Shared category icon tile used by Beranda and Jelajah.
 * Both surfaces use the same white tile and purple detailed pictogram;
 * the compact Jelajah tile is slightly smaller to fit its horizontal rail.
 */
export const ActivityCategoryIconTile: React.FC<ActivityCategoryIconTileProps> = ({
  categoryKey,
  iconName,
  title,
  isAndroidNative,
  variant = 'default',
}) => {
  const useMascot = isAndroidNative && hasActivityCategoryMascot(categoryKey);

  const sizeClassName = variant === 'home'
    ? 'h-12 w-12 rounded-2xl'
    : variant === 'compact'
      ? 'h-9 w-9 rounded-xl'
      : 'h-10 w-10 rounded-xl';
  const tileClassName = `relative flex ${sizeClassName} shrink-0 items-center justify-center border border-[#ECE7F2] bg-white text-[#6819C8] ${variant === 'home' ? 'shadow-[0_4px_10px_rgba(65,35,99,0.12),0_1px_2px_rgba(65,35,99,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]' : ''}`;
  const pictogramClassName = 'h-6 w-6';

  return (
    <span
      className={`yuku-activity-icon yuku-activity-icon--${categoryKey} ${tileClassName}${useMascot ? ' yuku-activity-icon--mascot' : ''}`}
      aria-hidden="true"
    >
      {useMascot
        ? renderActivityCategoryMascot(categoryKey, 'h-6 w-6 object-contain', false)
        : renderActivityCategoryIcon(iconName, title, pictogramClassName, categoryKey, false)}
    </span>
  );
};
