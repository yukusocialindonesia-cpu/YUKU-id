/**
 * Talent and Activity Types for YUKU
 */

export type ActivityCategoryId = string;

export interface ActivityCategory {
  id: ActivityCategoryId;
  title: string;
  description: string;
  iconName: string;
  examples: string[];
  isOnlineAvailable: boolean;
  isOfflineAvailable: boolean;
}

export type TalentGenderType = 'Pria' | 'Wanita' | 'Lainnya' | 'Pilih tidak menyebutkan';
export type GenderType = TalentGenderType | 'Semua';

export interface TalentServiceOffer {
  /** Stable UUID of the approved talent_services offer. */
  id: string;
  categoryId: ActivityCategoryId;
  title: string;
  description: string;
}

export interface TalentProfile {
  id: string;
  name: string;
  age?: number;
  city?: string;
  /** Approximate straight-line distance from the Customer's current location, in km. */
  distanceKm?: number;
  gender?: TalentGenderType;
  headline?: string;
  bio?: string;
  rating?: number;
  reviewCount?: number;
  completedHours?: number;
  avatarUrl?: string;
  activities: ActivityCategoryId[];
  serviceOffers?: TalentServiceOffer[];
  hourlyRate?: number;
  /** Legacy online field; mirrors hourlyRate for compatibility. */
  onlineChatRate?: number;
  minimumBookingHours?: number;
  languages?: string[];
  interests?: string[];
  serviceMode?: 'Offline & Online' | 'Offline Only' | 'Online Only' | string;
  isDemo?: boolean;
  /** Registration timestamp used to determine whether the talent is newly registered. */
  createdAt?: string;
  /** True only when YUKU admin has approved the talent after identity verification. */
  isVerified?: boolean;
  /** Whether the Talent is currently accepting new bookings. */
  isAcceptingBookings?: boolean;
}

export interface Testimonial {
  id: string;
  author: string;
  city: string;
  activity: string;
  quote: string;
  date: string;
  rating: number;
  isDemo?: boolean;
}
