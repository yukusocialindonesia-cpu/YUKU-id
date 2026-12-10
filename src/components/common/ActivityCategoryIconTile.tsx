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
 * Keeps the white rounded tile, purple pictogram, and icon sizing identical.
 */
export const ActivityCategoryIconTile: React.FC<ActivityCategoryIconTileProps> = ({
  categoryKey,
  iconName,
  title,
  isAndroidNative,
  variant = 'default',
}) => {
  const useMascot = isAndroidNative && hasActivityCategoryMascot(categoryKey);

  const tileClassName = variant === 'home'
    ? 'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#ECE7F2] bg-white text-[#6819C8] shadow-[0_4px_10px_rgba(65,35,99,0.12),0_1px_2px_rgba(65,35,99,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]'
    : variant === 'compact'
      ? 'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#ECE7F2] bg-white text-[#6819C8]'
      : 'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#ECE7F2] bg-white text-[#6819C8]';
  const pictogramClassName = variant === 'compact' ? 'h-5 w-5' : 'h-6 w-6';

  return (
    <span
      className={`yuku-activity-icon yuku-activity-icon--${categoryKey} ${tileClassName}${useMascot ? ' yuku-activity-icon--mascot' : ''}`}
      aria-hidden="true"
    >
      {useMascot
        ? renderActivityCategoryMascot(categoryKey, variant === 'compact' ? 'h-5 w-5 object-contain' : 'h-6 w-6 object-contain')
        : renderActivityCategoryIcon(iconName, title, pictogramClassName, categoryKey)}
    </span>
  );
};
