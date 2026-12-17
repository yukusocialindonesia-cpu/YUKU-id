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
 * Beranda uses the same 48px purple tile and white YUKU pictogram on Android and mobile web.
 * Jelajah keeps its existing platform-specific compact treatment.
 */
export const ActivityCategoryIconTile: React.FC<ActivityCategoryIconTileProps> = ({
  categoryKey,
  iconName,
  title,
  isAndroidNative,
  variant = 'default',
}) => {
  const isUnifiedHomeIcon = variant === 'home';
  const useMascot = !isUnifiedHomeIcon && isAndroidNative && hasActivityCategoryMascot(categoryKey);

  const sizeClassName = variant === 'home'
    ? 'h-12 w-12 rounded-2xl'
    : variant === 'compact'
      ? 'h-9 w-9 rounded-xl'
      : 'h-10 w-10 rounded-xl';
  // Beranda uses the same purple tile and white pictogram on web and native.
  // Jelajah keeps its compact white-tile treatment on mobile web.
  const usePurpleOnWhite = variant !== 'home' && !isAndroidNative;
  const pictogramColor = usePurpleOnWhite ? '#6819C8' : '#FFFFFF';
  const tileClassName = `relative flex ${sizeClassName} shrink-0 items-center justify-center ${usePurpleOnWhite
    ? 'border border-[#ECE7F2] bg-white text-[#6819C8] shadow-[0_3px_9px_rgba(61,35,91,0.10)]'
    : 'yuku-activity-icon--bold border border-[#8B45DF] bg-gradient-to-br from-[#6819C8] to-[#8528D8] text-white shadow-[0_4px_10px_rgba(65,20,110,0.24)]'}`;
  const pictogramClassName = 'h-6 w-6';

  return (
    <span
      className={`yuku-activity-icon yuku-activity-icon--${categoryKey} ${tileClassName}${useMascot ? ' yuku-activity-icon--mascot' : ''}`}
      aria-hidden="true"
      style={{ color: pictogramColor }}
    >
      {useMascot
        ? renderActivityCategoryMascot(categoryKey, 'h-6 w-6 object-contain', isAndroidNative)
        : renderActivityCategoryIcon(iconName, title, pictogramClassName, categoryKey, !usePurpleOnWhite)}
    </span>
  );
};
