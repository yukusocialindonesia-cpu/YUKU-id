import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import {
  Bell,
  CheckCheck,
  Calendar,
  CreditCard,
  ShieldAlert,
  Gift,
  Wallet,
  Loader2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { NotificationRow, NotificationType } from '../../types/database';
import { AppRoute } from '../../types/navigation';
import { PushNotificationToggle } from './PushNotificationToggle';

interface PanelPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

// Viewport-level placement for the notification panel. The panel is rendered in
// a portal and positioned from the bell's own rectangle, so it cannot depend on
// which header (home, navbar, layout) or transformed ancestor hosts the bell.
const PANEL_VIEWPORT_MARGIN = 12;
const PANEL_MIN_HEIGHT = 160;
const PANEL_MAX_HEIGHT = 480; // 30rem
const PANEL_Z_INDEX = 90;

export const computeNotificationPanelPosition = (
  trigger: DOMRect,
  viewportWidth: number,
  viewportHeight: number,
  bottomNavTop: number | null,
  isNativeAndroid: boolean,
  safeAreaTopInset = 36,
): PanelPosition => {
  const margin = PANEL_VIEWPORT_MARGIN;
  const safeWidth = Math.max(0, viewportWidth);
  const safeHeight = Math.max(0, viewportHeight);
  const preferredWidth = isNativeAndroid ? 304 : safeWidth >= 640 ? 384 : 320;
  const width = Math.min(preferredWidth, Math.max(0, safeWidth - margin * 2));
  const left = Math.min(
    Math.max(margin, trigger.right - width),
    Math.max(margin, safeWidth - width - margin),
  );

  const gap = safeWidth >= 640 ? 12 : 8;
  // Native Android can draw the WebView underneath the system status bar.
  // Keep the dropdown below that area instead of using the generic 12px margin.
  const safeTop = isNativeAndroid ? Math.max(36, safeAreaTopInset + 8) : margin;
  const bottomLimit = Math.max(
    safeTop,
    bottomNavTop !== null
      ? Math.min(safeHeight - margin, bottomNavTop - 8)
      : safeHeight - margin,
  );
  const belowTop = Math.max(safeTop, trigger.bottom + gap);
  const availableBelow = Math.max(0, bottomLimit - belowTop);
  const availableAbove = Math.max(0, trigger.top - gap - safeTop);
  const minimumHeight = Math.min(
    PANEL_MIN_HEIGHT,
    Math.max(80, safeHeight - safeTop - margin),
  );
  const placeBelow =
    availableBelow >= minimumHeight ||
    (availableBelow > 0 && availableBelow >= availableAbove);
  const availableHeight = placeBelow ? availableBelow : availableAbove;
  const maxHeight = Math.min(
    PANEL_MAX_HEIGHT,
    availableHeight,
    Math.max(0, safeHeight - safeTop - margin),
  );
  const top = placeBelow
    ? belowTop
    : Math.max(safeTop, trigger.top - gap - maxHeight);

  return { top, left, width, maxHeight };
};

interface NotificationBellProps {
  userId: string;
  userRole?: string | null;
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
}

interface NotificationGroup {
  key: string;
  latest: NotificationRow;
  items: NotificationRow[];
  unreadCount: number;
}

export const groupNotifications = (rows: NotificationRow[]): NotificationGroup[] => {
  const groups = new Map<string, NotificationRow[]>();

  rows.forEach((row) => {
    const eventKey = typeof row.metadata?.event_key === 'string'
      ? row.metadata.event_key
      : null;
    const bookingId = typeof row.metadata?.booking_id === 'string'
      ? row.metadata.booking_id
      : null;

    let key: string;
    if (eventKey) {
      key = `event:${eventKey}`;
    } else if (bookingId) {
      key = `booking:${bookingId}:${row.title}`;
    } else {
      // Keep distinct submissions/events separate unless the server supplies
      // a stable event_key that explicitly identifies the same logical event.
      key = `notification:${row.id}`;
    }

    const existing = groups.get(key);
    if (existing) existing.push(row);
    else groups.set(key, [row]);
  });

  return Array.from(groups.entries()).map(([key, items]) => {
    const ordered = [...items].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    return {
      key,
      latest: ordered[0],
      items: ordered,
      unreadCount: ordered.filter((item) => !item.is_read).length,
    };
  });
};

export const NotificationBell: React.FC<NotificationBellProps> = ({
  userId,
  userRole,
  onNavigate,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const seenNotificationIds = useRef<Set<string> | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panelPosition, setPanelPosition] = useState<PanelPosition | null>(null);
  // Prevent a late response for a previous account from populating this bell
  // after a shared-device account switch or sign-out/sign-in race.
  const activeUserIdRef = useRef(userId);
  const notificationLoadIdRef = useRef(0);

  const playNotificationSound = useCallback(async (type: NotificationType, force = false) => {
    if ((!soundEnabled && !force) || typeof window === 'undefined') return;

    try {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return;
      const audioContext = new AudioContextClass();
      // Mobile browsers often keep AudioContext suspended until a user gesture.
      if (audioContext.state === 'suspended') await audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const frequencies: Record<string, number> = {
        booking_update: 660,
        payment_status: 880,
        payout_status: 740,
        referral_bonus: 990,
        system_alert: 520,
      };

      oscillator.type = 'sine';
      oscillator.frequency.value = frequencies[type] ?? 660;
      gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, audioContext.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.22);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + 0.24);
      oscillator.onended = () => {
        void audioContext.close();
      };
    } catch {
      // Audio may be blocked until the user interacts with the page.
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      const savedPreference = window.localStorage.getItem(`yuku-notification-sound:${userId}`);
      // Sound is enabled by default for all roles on first use; an explicit
      // on/off choice is always respected and remains saved on this device.
      setSoundEnabled(savedPreference === null ? true : savedPreference === 'on');
      if (savedPreference === null) {
        window.localStorage.setItem(`yuku-notification-sound:${userId}`, 'on');
      }
    } catch {
      setSoundEnabled(true);
    }
  }, [userRole, userId]);

  const loadNotifications = useCallback(async (playForNew = false) => {
    const requestedUserId = userId;
    if (!requestedUserId || activeUserIdRef.current !== requestedUserId) return;
    const requestId = ++notificationLoadIdRef.current;
    setIsLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, user_id, title, message, type, is_read, metadata, created_at')
        .eq('user_id', requestedUserId)
        .order('created_at', { ascending: false })
        .limit(20);

      // Ignore responses started under an older account or superseded request.
      if (
        requestId !== notificationLoadIdRef.current ||
        activeUserIdRef.current !== requestedUserId
      ) return;

      if (error) {
        setLoadError('Notifikasi belum dapat dimuat. Periksa koneksi lalu coba lagi.');
        return;
      }

      if (data) {
        const rows = data as NotificationRow[];
        const previousIds = seenNotificationIds.current;
        if (previousIds && playForNew) {
          const newest = rows.find((item) => !item.is_read && !previousIds.has(item.id));
          if (newest) playNotificationSound(newest.type);
        }
        seenNotificationIds.current = new Set(rows.map((item) => item.id));
        setNotifications(rows);
      }
    } catch {
      if (
        requestId === notificationLoadIdRef.current &&
        activeUserIdRef.current === requestedUserId
      ) {
        setLoadError('Notifikasi belum dapat dimuat. Periksa koneksi lalu coba lagi.');
      }
    } finally {
      if (
        requestId === notificationLoadIdRef.current &&
        activeUserIdRef.current === requestedUserId
      ) setIsLoading(false);
    }
  }, [userId, playNotificationSound]);

  useEffect(() => {
    activeUserIdRef.current = userId;
    // Invalidate in-flight requests before clearing the previous account's data.
    notificationLoadIdRef.current += 1;
    seenNotificationIds.current = null;
    setNotifications([]);
    setLoadError(null);
    setIsLoading(false);

    if (userId) loadNotifications();
  }, [userId, loadNotifications]);

  useEffect(() => {
    if (!userId) return;

    // Refresh the badge when the app becomes visible/focused again.
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadNotifications(true);
      }
    };
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    if (!isOpen) {
      return () => {
        window.removeEventListener('focus', refreshWhenVisible);
        document.removeEventListener('visibilitychange', refreshWhenVisible);
      };
    }

    // Subscribe only while the user is viewing the notification panel.
    const channelName = `user-notifications-${userId}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          loadNotifications(true);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [userId, isOpen, loadNotifications]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideBell = containerRef.current?.contains(target) ?? false;
      const insidePanel = panelRef.current?.contains(target) ?? false;
      if (containerRef.current && !insideBell && !insidePanel) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Measure before paint and keep the portal aligned with viewport and navigation changes.
  useLayoutEffect(() => {
    if (!isOpen) {
      setPanelPosition(null);
      return;
    }

    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setPanelPosition(null);
        return;
      }

      const nav = document.querySelector<HTMLElement>('.yuku-app-bottom-nav');
      const navRect = nav?.getBoundingClientRect();
      const navTop = navRect && navRect.height > 0 && navRect.top < window.innerHeight
        ? navRect.top
        : null;
      const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
      const safeAreaTopInset = isNativeAndroid
        ? Number.parseFloat(
            window.getComputedStyle(document.documentElement)
              .getPropertyValue('--yuku-safe-area-top'),
          ) || 0
        : 0;
      const next = computeNotificationPanelPosition(
        rect,
        document.documentElement.clientWidth || window.innerWidth,
        window.innerHeight,
        navTop,
        isNativeAndroid,
        safeAreaTopInset || 36,
      );
      setPanelPosition((previous) => (
        previous &&
        previous.top === next.top &&
        previous.left === next.left &&
        previous.width === next.width &&
        previous.maxHeight === next.maxHeight
          ? previous
          : next
      ));
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.addEventListener('scroll', update, true);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.removeEventListener('scroll', update, true);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, [isOpen]);

  useEffect(() => {
    const openBell = () => setIsOpen(true);
    window.addEventListener('yuku:open-notifications', openBell);
    return () => window.removeEventListener('yuku:open-notifications', openBell);
  }, []);

  const notificationGroups = groupNotifications(notifications);
  const unreadCount = notificationGroups.reduce(
    (total, group) => total + (group.unreadCount > 0 ? 1 : 0),
    0,
  );

  const getTargetRoute = (item: NotificationRow): AppRoute | null => {
    const bookingId = typeof item.metadata?.booking_id === 'string'
      ? item.metadata.booking_id
      : null;
    if (bookingId && (item.type === 'booking_update' || item.type === 'payment_status')) {
      return '/riwayat-booking';
    }

    const metaRoute = item.metadata?.route;
    if (typeof metaRoute === 'string' && metaRoute.startsWith('/')) {
      return metaRoute as AppRoute;
    }

    switch (item.type) {
      case 'booking_update':
      case 'payment_status':
        return '/riwayat-booking';
      case 'payout_status':
      case 'referral_bonus':
        return '/dashboard-talent';
      case 'system_alert':
        if (item.title.toLowerCase().includes('ktp')) {
          return userRole === 'talent' ? '/dashboard-talent' : '/verifikasi-ktp';
        }
        return userRole === 'talent' ? '/dashboard-talent' : '/riwayat-booking';
      default:
        return null;
    }
  };

  const handleNotificationClick = (group: NotificationGroup) => {
    const item = group.latest;
    const targetRoute = getTargetRoute(item);

    // Navigate immediately on tap. A slow or blocked Supabase update must
    // never make a notification appear unclickable on native Android.
    if (targetRoute) {
      setIsOpen(false);
      const bookingId = typeof item.metadata?.booking_id === 'string'
          ? item.metadata.booking_id
          : null;
        onNavigate(targetRoute, bookingId ? { bookingId } : undefined);
    }

    const unreadItems = group.items.filter((notification) => !notification.is_read);
    if (unreadItems.length === 0) return;

    const unreadIds = new Set(unreadItems.map((notification) => notification.id));
    setNotifications((previous) =>
      previous.map((notification) =>
        unreadIds.has(notification.id) ? { ...notification, is_read: true } : notification
      )
    );

    // Persist read state in the background; navigation does not wait for it.
    void Promise.resolve(
      supabase
        .from('notifications')
        .update({ is_read: true })
        .in('id', unreadItems.map((notification) => notification.id))
        .eq('user_id', userId)
    )
      .then(({ error }) => {
        if (error) {
          setNotifications((previous) =>
            previous.map((notification) =>
              unreadIds.has(notification.id) ? { ...notification, is_read: false } : notification
            )
          );
        }
      })
      .catch(() => {
        setNotifications((previous) =>
          previous.map((notification) =>
            unreadIds.has(notification.id) ? { ...notification, is_read: false } : notification
          )
        );
      });
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isMarkingAll) return;
    setIsMarkingAll(true);
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', userId)
        .eq('is_read', false);

      if (!error) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      }
    } finally {
      setIsMarkingAll(false);
    }
  };

  const renderIcon = (type: NotificationType) => {
    switch (type) {
      case 'booking_update':
        return <Calendar className="w-4 h-4 text-white" />;
      case 'payment_status':
        return <CreditCard className="w-4 h-4 text-white" />;
      case 'payout_status':
        return <Wallet className="w-4 h-4 text-white" />;
      case 'referral_bonus':
        return <Gift className="w-4 h-4 text-white" />;
      case 'system_alert':
      default:
        return <ShieldAlert className="w-4 h-4 text-white" />;
    }
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          const next = !isOpen;
          setIsOpen(next);
          if (next) loadNotifications();
        }}
        className="relative flex h-9 w-9 min-h-9 min-w-9 items-center justify-center rounded-xl border-0 bg-transparent p-0 text-[#6819C8] shadow-none transition hover:bg-[#F4F4F6] hover:text-[#53169D] cursor-pointer"
        aria-label="Notifikasi"
        aria-expanded={isOpen}
      >
        <Bell aria-hidden="true" className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && panelPosition && createPortal(
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Notifikasi"
          style={{
            position: 'fixed',
            top: panelPosition.top,
            left: panelPosition.left,
            width: panelPosition.width,
            maxHeight: panelPosition.maxHeight,
            zIndex: PANEL_Z_INDEX,
          }}
          className="yuku-notification-dropdown flex flex-col overflow-hidden rounded-[1.35rem] border border-[#E7E7EB] bg-white shadow-[0_18px_48px_rgba(36,33,42,0.14)] ring-1 ring-[#E7E7EB] backdrop-blur-2xl">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[#E7E7EB] bg-white px-3.5 py-3 sm:px-4 sm:py-3.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-slate-900">Notifikasi</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#F4F4F6] text-[#53169D] text-[10px] font-bold">
                  {unreadCount} baru
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                try {
                  window.localStorage.setItem(`yuku-notification-sound:${userId}`, next ? 'on' : 'off');
                } catch {
                  // Keep the preference for this session if storage is unavailable.
                }
                if (next) void playNotificationSound('booking_update', true);
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 text-[11px] font-bold text-slate-600 transition-colors hover:bg-[#F4F4F6] hover:text-[#53169D] cursor-pointer"
              aria-label={soundEnabled ? 'Matikan suara notifikasi' : 'Aktifkan suara notifikasi'}
              title={soundEnabled ? 'Suara notifikasi aktif' : 'Suara notifikasi mati'}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'Suara aktif' : 'Suara mati'}</span>
            </button>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={isMarkingAll}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 text-[11px] font-bold text-[#6819C8] transition-colors hover:bg-[#F4F4F6] hover:text-[#3D1174] cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Tandai semua dibaca</span>
              </button>
            )}
          </div>

          <PushNotificationToggle />

          <div className="min-h-0 flex-1 divide-y divide-[#E7E7EB] overflow-y-auto overscroll-contain bg-white">
            {isLoading && notifications.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#6819C8]" />
                <span>Memuat notifikasi...</span>
              </div>
            ) : loadError && notifications.length === 0 ? (
              <div className="space-y-3 px-5 py-12 text-center" role="alert">
                <Bell className="w-7 h-7 text-amber-500 mx-auto" strokeWidth={2} />
                <p className="text-xs font-bold text-slate-800">Notifikasi gagal dimuat</p>
                <p className="text-[11px] leading-relaxed text-slate-500">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadNotifications()}
                  disabled={isLoading}
                  className="min-h-10 rounded-xl bg-[#6819C8] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {isLoading ? 'Memuat...' : 'Coba lagi'}
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="space-y-2 px-5 py-12 text-center">
                <Bell className="w-7 h-7 text-slate-300 mx-auto" strokeWidth={2} />
                <p className="text-xs font-bold text-slate-700">Belum ada notifikasi baru</p>
                <p className="text-[11px] text-slate-400">
                  Pembaruan booking, pengajuan jasa profesional, verifikasi e-KTP, dan pencairan dana akan muncul di sini.
                </p>
              </div>
            ) : (
              <>
                {loadError && (
                  <div className="flex items-center justify-between gap-3 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900" role="alert">
                    <span>{loadError}</span>
                    <button
                      type="button"
                      onClick={() => void loadNotifications()}
                      disabled={isLoading}
                      className="shrink-0 font-bold underline disabled:opacity-50"
                    >
                      Coba lagi
                    </button>
                  </div>
                )}
                {notificationGroups.map((group) => {
                const item = group.latest;
                return (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => handleNotificationClick(group)}
                  className={`flex min-h-[76px] w-full cursor-pointer items-start gap-2.5 px-3.5 py-3.5 text-left transition-all duration-200 sm:gap-3 sm:px-4 sm:py-3.5 ${
                    group.unreadCount === 0
                      ? 'bg-white/70 hover:bg-[#F4F4F6]/70'
                      : 'bg-[#F4F4F6] shadow-[inset_3px_0_0_#6819C8] hover:bg-[#F4F4F6]'
                  }`}
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#6819C8] text-white sm:h-10 sm:w-10 sm:rounded-2xl">
                    {renderIcon(item.type)}
                  </div>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="text-xs font-bold text-slate-900 leading-snug">
                          {item.title}
                        </p>
                        {group.items.length > 1 && (
                          <span className="shrink-0 rounded-full bg-[#EEE6F7] px-1.5 py-0.5 text-[9px] font-extrabold text-[#6819C8]">
                            {group.items.length}
                          </span>
                        )}
                      </div>
                      {group.unreadCount > 0 && (
                        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#6819C8] shadow-[0_0_0_3px_rgba(104, 25, 200,0.12)]" />
                      )}
                    </div>
                    <p className="break-words text-[11px] leading-relaxed text-slate-600">
                      {item.message}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {formatTime(item.created_at)}
                    </p>
                  </div>
                </button>
                );
                })}
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};
