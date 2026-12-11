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
 * Android Beranda and Jelajah share one bold purple tile with a white pictogram.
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
      ? 'h-8 w-8 rounded-lg'
      : 'h-10 w-10 rounded-xl';
  const tileClassName = `relative flex ${sizeClassName} shrink-0 items-center justify-center ${isAndroidNative
    ? 'yuku-activity-icon--bold border border-[#8B45DF] bg-gradient-to-br from-[#6819C8] to-[#8528D8] text-white shadow-[0_4px_10px_rgba(65,20,110,0.24)] [&_svg]:brightness-0 [&_svg]:invert'
    : 'border border-[#ECE7F2] bg-white text-[#6819C8]'} ${variant === 'home' && !isAndroidNative ? 'shadow-[0_4px_10px_rgba(65,35,99,0.12),0_1px_2px_rgba(65,35,99,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]' : ''}`;
  const pictogramClassName = variant === 'compact' ? 'h-5 w-5' : 'h-6 w-6';

  return (
    <span
      className={`yuku-activity-icon yuku-activity-icon--${categoryKey} ${tileClassName}${useMascot ? ' yuku-activity-icon--mascot' : ''}`}
      aria-hidden="true"
    >
      {useMascot
        ? renderActivityCategoryMascot(categoryKey, variant === 'compact' ? 'h-5 w-5 object-contain' : 'h-6 w-6 object-contain', true)
        : renderActivityCategoryIcon(iconName, title, pictogramClassName, categoryKey, true)}
    </span>
  );
};
