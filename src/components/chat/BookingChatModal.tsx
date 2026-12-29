import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { YukuIcon } from '../common/YukuIcon';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { BookingMessageRow } from '../../types/database';
import { acquireBodyScrollLock } from '../../utils/bodyScrollLock';
import { getIndonesiaTimezone, getIndonesiaTimeLabel, formatZonedDateTime } from '../../utils/indonesiaTimezones';

export interface ChatBookingSummary {
  id: string;
  booking_code: string;
  status: string;
  start_time: string;
  duration_hours: number;
  meeting_location_name: string;
  activity_title?: string;
  talent_city?: string;
}

interface BookingChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: ChatBookingSummary | null;
  currentUserId: string;
  partnerName: string;
  partnerRoleLabel: string;
  partnerAvatar?: string | null;
}

interface UiChatMessage extends BookingMessageRow {
  pending?: boolean;
}

const CHAT_IMAGE_PREFIX = '[[YUKU_IMAGE]]';
const CHAT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const CHAT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

function getChatImagePath(message: string): string | null {
  if (!message.startsWith(CHAT_IMAGE_PREFIX)) return null;
  const firstLine = message.slice(CHAT_IMAGE_PREFIX.length).split('\n', 1)[0];
  return firstLine || null;
}

function getChatMessageCaption(message: string): string {
  if (!message.startsWith(CHAT_IMAGE_PREFIX)) return message;
  return message.slice(CHAT_IMAGE_PREFIX.length).split('\n').slice(1).join('\n').trim();
}

function playIncomingChatNotificationSound(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(`yuku-notification-sound:${userId}`) !== 'on') return;
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    const audioContext = new AudioContextClass();
    void (async () => {
      try {
        if (audioContext.state === 'suspended') await audioContext.resume();
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(740, audioContext.currentTime);
        oscillator.frequency.setValueAtTime(990, audioContext.currentTime + 0.11);
        gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.10, audioContext.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.30);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start();
        oscillator.stop(audioContext.currentTime + 0.32);
        oscillator.onended = () => { void audioContext.close(); };
      } catch {
        void audioContext.close();
      }
    })();
  } catch {
    // Respect the user's sound preference and browser audio restrictions.
  }
}

function getChatImageExtension(file: File): string {
  if (file.type === 'image/jpeg') return 'jpg';
  if (file.type === 'image/png') return 'png';
  return 'webp';
}

const CHAT_VISIBLE_STATUSES = [
  'paid_held_in_escrow',
  'confirmed_by_talent',
  'in_progress',
  'completed',
  'disputed_hold',
] as const;

const CHAT_SENDABLE_STATUSES = [
  'paid_held_in_escrow',
  'confirmed_by_talent',
  'in_progress',
] as const;

const STARTER_PROMPTS = [
  'Halo! Konfirmasi jadwal & titik temu kita ya.',
  'Di area mana persisnya kita ketemu nanti?',
  'Apakah ada preferensi topik atau aktivitas?',
];

export const BookingChatModal: React.FC<BookingChatModalProps> = ({
  isOpen,
  onClose,
  booking,
  currentUserId,
  partnerName,
  partnerRoleLabel,
  partnerAvatar,
}) => {
  const { accountStatus } = useAuth();
  const canUseBookingChat = accountStatus === 'active';
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(true);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [isSending, setIsSending] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [isPartnerOnline, setIsPartnerOnline] = useState(false);
  const [isPartnerTyping, setIsPartnerTyping] = useState(false);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const typingClearTimerRef = useRef<number | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  const scrollToBottom = useCallback((instant = false) => {
    window.setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({
        behavior: instant ? 'auto' : 'smooth',
      });
    }, 30);
  }, []);

  useEffect(() => {
    if (!selectedImage) {
      setImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedImage);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedImage]);

  const resolveMessageImage = useCallback(async (message: UiChatMessage) => {
    const path = getChatImagePath(message.message);
    if (!path || message.pending) return;
    try {
      const { data, error } = await supabase.storage
        .from('booking-chat-attachments')
        .createSignedUrl(path, 60 * 60);
      if (!error && data?.signedUrl) {
        setImageUrls((prev) => ({ ...prev, [message.id]: data.signedUrl }));
      }
    } catch {
      // A failed photo preview must not block the text conversation from loading.
    }
  }, []);

  const markIncomingAsRead = useCallback(
    async (bookingId: string) => {
      try {
        await supabase
          .from('booking_messages')
          .update({ is_read: true })
          .eq('booking_id', bookingId)
          .neq('sender_id', currentUserId)
          .eq('is_read', false);
      } catch {
        // Non-critical read-receipt update
      }
    },
    [currentUserId]
  );

  const loadMessages = useCallback(
    async (bookingId: string) => {
      setIsLoadingMessages(true);
      setMigrationMissing(false);
      setErrorMsg(null);
      try {
        const { data, error } = await supabase
          .from('booking_messages')
          .select('id, booking_id, sender_id, message, is_read, created_at')
          .eq('booking_id', bookingId)
          .order('created_at', { ascending: true });

        if (error) {
          const msg = error.message.toLowerCase();
          if (msg.includes('booking_messages') || msg.includes('does not exist') || msg.includes('schema cache')) {
            setMigrationMissing(true);
            setMessages([]);
            return;
          }
          throw error;
        }

        setMigrationMissing(false);
        const rows = (data as BookingMessageRow[]) || [];
        setMessages(rows);
        await Promise.all(rows.map((row) => resolveMessageImage(row as UiChatMessage)));
        scrollToBottom(true);

        if (rows.some((r) => r.sender_id !== currentUserId && !r.is_read)) {
          markIncomingAsRead(bookingId);
        }
      } catch (err: any) {
        setErrorMsg(err?.message || 'Gagal memuat riwayat percakapan.');
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [currentUserId, markIncomingAsRead, resolveMessageImage, scrollToBottom]
  );

  useEffect(() => {
    if (!isOpen || !booking) return;
    const previouslyFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseBodyScrollLock = acquireBodyScrollLock();
    const dialog = dialogRef.current;
    dialog?.focus();
    const getFocusableElements = () => dialog
      ? Array.from(dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'))
      : [];
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = getFocusableElements();
      if (!focusable.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseBodyScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocusedElement?.isConnected) previouslyFocusedElement.focus();
    };
  }, [isOpen, booking, onClose]);

  useEffect(() => {
    if (!isOpen || !booking?.id || !currentUserId || !canUseBookingChat || !CHAT_VISIBLE_STATUSES.includes(booking.status as (typeof CHAT_VISIBLE_STATUSES)[number])) return;

    setMessages([]);
    setDraft('');
    setIsPartnerOnline(false);
    setIsPartnerTyping(false);
    setConnectionState('connecting');

    loadMessages(booking.id);

    const channel = supabase.channel(`booking-chat:${booking.id}`, {
      config: {
        // Presence and typing broadcasts must pass realtime.messages RLS.
        private: true,
        presence: { key: currentUserId },
      },
    });

    channel
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'booking_messages',
          filter: `booking_id=eq.${booking.id}`,
        },
        (payload) => {
          const incoming = payload.new as BookingMessageRow;
          if (!incoming?.id) return;

          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) {
              return prev;
            }
            return [...prev, incoming];
          });
          resolveMessageImage(incoming as UiChatMessage);

          if (incoming.sender_id !== currentUserId) {
            playIncomingChatNotificationSound(currentUserId);
            setIsPartnerTyping(false);
            markIncomingAsRead(booking.id);
          }

          scrollToBottom();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'booking_messages',
          filter: `booking_id=eq.${booking.id}`,
        },
        (payload) => {
          const updated = payload.new as BookingMessageRow;
          if (!updated?.id) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, is_read: updated.is_read } : m))
          );
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const otherUsersOnline = Object.keys(state).some((key) => key !== currentUserId);
        setIsPartnerOnline(otherUsersOnline);
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload || payload.user_id === currentUserId) return;
        setIsPartnerTyping(Boolean(payload.is_typing));
        if (typingClearTimerRef.current !== null) {
          window.clearTimeout(typingClearTimerRef.current);
        }
        if (payload.is_typing) {
          typingClearTimerRef.current = window.setTimeout(() => {
            setIsPartnerTyping(false);
          }, 2600);
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionState('connected');
          try {
            await channel.track({ user_id: currentUserId, online_at: new Date().toISOString() });
          } catch {
            // Presence tracking optional
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionState('reconnecting');
        }
      });

    channelRef.current = channel;

    return () => {
      if (typingClearTimerRef.current !== null) {
        window.clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [isOpen, booking?.id, booking?.status, currentUserId, canUseBookingChat, loadMessages, markIncomingAsRead, resolveMessageImage, scrollToBottom]);

  const emitTypingStatus = useCallback(
    (isTyping: boolean) => {
      const channel = channelRef.current;
      if (!channel || !canUseBookingChat) return;
      const now = Date.now();
      if (isTyping && now - lastTypingEmitRef.current < 1200) return;
      lastTypingEmitRef.current = now;

      channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { user_id: currentUserId, is_typing: isTyping },
      });
    },
    [currentUserId, canUseBookingChat]
  );

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking || !currentUserId || !canUseBookingChat || isSending || !CHAT_SENDABLE_STATUSES.includes(booking.status as (typeof CHAT_SENDABLE_STATUSES)[number])) return;

    const cleanText = draft.trim();
    if (!cleanText && !selectedImage) return;
    if (selectedImage && !CHAT_IMAGE_TYPES.includes(selectedImage.type as (typeof CHAT_IMAGE_TYPES)[number])) {
      setErrorMsg('Format foto harus JPG, PNG, atau WebP.');
      return;
    }
    if (selectedImage && selectedImage.size > CHAT_IMAGE_MAX_BYTES) {
      setErrorMsg('Ukuran foto maksimal 5 MB.');
      return;
    }
    if (cleanText.length > 1000) {
      setErrorMsg('Pesan maksimal 1.000 karakter.');
      return;
    }

    setErrorMsg(null);
    setIsSending(true);
    emitTypingStatus(false);

    const tempId = `optimistic-${Date.now()}`;
    let uploadedImagePath: string | null = null;
    let messageContent = cleanText;
    const optimisticMessage: UiChatMessage = {
      id: tempId,
      booking_id: booking.id,
      sender_id: currentUserId,
      message: cleanText || (selectedImage ? 'Foto' : ''),
      is_read: false,
      created_at: new Date().toISOString(),
      pending: true,
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    setDraft('');
    scrollToBottom();

    try {
      if (selectedImage) {
        const filePath = `${booking.id}/${currentUserId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${getChatImageExtension(selectedImage)}`;
        const { error: uploadError } = await supabase.storage
          .from('booking-chat-attachments')
          .upload(filePath, selectedImage, {
            cacheControl: '3600',
            contentType: selectedImage.type,
            upsert: false,
          });
        if (uploadError) throw uploadError;
        uploadedImagePath = filePath;
        messageContent = `${CHAT_IMAGE_PREFIX}${filePath}${cleanText ? `\n${cleanText}` : ''}`;
        if (messageContent.length > 1000) {
          throw new Error('Keterangan foto terlalu panjang. Ringkas pesan agar foto dapat dikirim.');
        }
      }

      const { data: insertedRow, error } = await supabase
        .from('booking_messages')
        .insert({
          booking_id: booking.id,
          sender_id: currentUserId,
          message: messageContent,
        })
        .select('id, booking_id, sender_id, message, is_read, created_at')
        .single();

      if (error) throw error;

      const confirmed = insertedRow as BookingMessageRow;
      setSelectedImage(null);
      if (uploadedImagePath) {
        const { data: signed, error: signedError } = await supabase.storage
          .from('booking-chat-attachments')
          .createSignedUrl(uploadedImagePath, 60 * 60);
        if (!signedError && signed?.signedUrl) {
          setImageUrls((prev) => ({ ...prev, [confirmed.id]: signed.signedUrl }));
        }
      }
      setMessages((prev) => {
        const alreadyInsertedViaRealtime = prev.some((m) => m.id === confirmed.id);
        if (alreadyInsertedViaRealtime) {
          return prev.filter((m) => m.id !== tempId);
        }
        return prev.map((m) => (m.id === tempId ? confirmed : m));
      });
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      if (uploadedImagePath) {
        await supabase.storage.from('booking-chat-attachments').remove([uploadedImagePath]);
      }
      setDraft(cleanText);
      const msg = err?.message || 'Gagal mengirim pesan.';
      if (msg.toLowerCase().includes('booking_messages') || msg.toLowerCase().includes('does not exist')) {
        setMigrationMissing(true);
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen || !booking || !CHAT_VISIBLE_STATUSES.includes(booking.status as (typeof CHAT_VISIBLE_STATUSES)[number])) return null;
  const isReadOnlyChat = !canUseBookingChat || ['completed', 'disputed_hold'].includes(booking.status);

  const scheduleTimezone = getIndonesiaTimezone(booking.talent_city);
  const scheduleText = scheduleTimezone
    ? `${formatZonedDateTime(booking.start_time, scheduleTimezone)} ${getIndonesiaTimeLabel(booking.talent_city)}`
    : `${new Date(booking.start_time).toLocaleString('id-ID')} (zona waktu layanan belum terverifikasi)`;

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-[#1E0938]/65 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Chat booking ${booking.booking_code}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[96dvh] w-full flex-col overflow-hidden rounded-t-[1.6rem] border border-white/80 bg-[linear-gradient(180deg,#FFFFFF_0%,#FCFAFF_100%)] shadow-[0_28px_90px_rgba(30,9,56,0.28)] sm:h-[680px] sm:max-h-[90dvh] sm:max-w-xl sm:rounded-[1.8rem] sm:ring-1 sm:ring-white/50"
      >
        {/* Top Chat Header */}
        <div className="relative flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-gradient-to-r from-[#3D1174] via-[#53169D] to-[#6819C8] px-3 pb-3 pt-3 text-white shadow-[0_10px_28px_rgba(30,9,56,0.22)] sm:px-4 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/30 bg-white/15 shadow-[0_0_0_3px_rgba(255,255,255,0.08)]">
              {partnerAvatar ? (
                <img
                  src={partnerAvatar}
                  alt={partnerName}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <YukuIcon name="user" className="w-5 h-5 text-purple-200" variant="plain" />
              )}
              {isPartnerOnline && (
                <span
                  title="Sedang aktif di chat"
                  className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-purple-950"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white truncate">{partnerName}</h3>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/15 text-purple-100 shrink-0">
                  {partnerRoleLabel}
                </span>
              </div>
              <div className="text-[11px] text-purple-200/90 flex items-center gap-1.5">
                {isPartnerTyping ? (
                  <span className="text-amber-300 font-semibold">Sedang mengetik...</span>
                ) : isPartnerOnline ? (
                  <span className="text-emerald-300 font-medium">Online di ruang chat</span>
                ) : connectionState === 'connected' ? (
                  <span>Chat Real-Time Aktif</span>
                ) : (
                  <span>Menghubungkan...</span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela chat"
            className="p-2 rounded-xl text-purple-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <YukuIcon name="close" className="w-5 h-5" variant="plain" />
          </button>
        </div>

        {/* Booking Context Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#6819C8]/15 bg-white/90 px-3 py-2 text-[11px] text-slate-700 backdrop-blur-xl sm:px-4 sm:py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span className="font-mono font-extrabold text-[#3D1174] bg-white border border-purple-200 px-2 py-0.5 rounded">
              {booking.booking_code}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
              <YukuIcon name="calendar" className="w-3.5 h-3.5 text-[#6819C8] shrink-0" variant="plain" />
              <span>{scheduleText} ({booking.duration_hours}j)</span>
            </span>
            <span className="inline-flex min-w-0 max-w-full items-start gap-1 text-slate-600 sm:max-w-[240px]">
              <YukuIcon name="location" className="w-3.5 h-3.5 text-amber-600 shrink-0" variant="plain" />
              <span className="min-w-0 whitespace-normal break-words leading-relaxed">{booking.meeting_location_name}</span>
            </span>
          </div>
        </div>

        {/* Safety Strip */}
        <div className="flex shrink-0 items-start gap-1.5 border-b border-amber-100/80 bg-amber-50/90 px-3 py-1.5 text-[10px] leading-relaxed text-amber-900 sm:px-4 sm:py-2.5 sm:text-[11px]">
          <YukuIcon name="shield" className="w-3.5 h-3.5 text-amber-700 shrink-0" variant="plain" />
          <span className="truncate">
            Bahas detail sesi &amp; titik temu di ruang publik. Hindari transaksi di luar platform YUKU.
          </span>
        </div>

        {/* Message List */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#F7F7F8] p-3.5 sm:p-4">
          {migrationMissing ? (
            <div className="space-y-1.5 rounded-2xl border border-amber-200/90 bg-amber-50/95 p-4 text-xs text-amber-900 shadow-sm">
              <div className="font-bold flex items-center gap-1.5">
                <YukuIcon name="alert" className="w-4 h-4 text-amber-600 shrink-0" variant="plain" />
                <span>Tabel Chat Belum Diaktifkan di Supabase</span>
              </div>
              <p className="text-amber-800 leading-relaxed">
                Layanan chat belum tersedia karena struktur database belum siap atau belum tersinkron.
                Coba muat ulang beberapa saat lagi. Jika masalah berlanjut, hubungi tim bantuan YUKU.
                Jangan menjalankan file SQL secara manual dari aplikasi.
              </p>
            </div>
          ) : isLoadingMessages ? (
            <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2 py-12">
              <Loader2 className="w-6 h-6 animate-spin text-[#6819C8]" />
              <span>Memuat percakapan...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 space-y-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-[1.25rem] bg-white text-[#6819C8] shadow-[0_12px_28px_rgba(76,29,149,0.12)] ring-1 ring-purple-100">
                <YukuIcon name="messages" className="w-6 h-6" variant="plain" />
              </div>
              <div className="space-y-1 max-w-xs">
                <p className="text-sm font-bold text-slate-800">
                  Mulai Diskusi Detail Booking
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Kirim pesan pertama ke {partnerName} untuk menyepakati titik temu, aktivitas, atau pertanyaan seputar jadwal.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setDraft(prompt)}
                    className="px-3 py-1.5 bg-white hover:bg-[#F4F4F6] text-[#3D1174] border border-[#E7E7EB] rounded-xl text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.sender_id === currentUserId;
              const timeStr = new Date(msg.created_at).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              });
              const imagePath = getChatImagePath(msg.message);
              const messageCaption = getChatMessageCaption(msg.message);

              return (
                <div
                  key={msg.id}
                  className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs space-y-1 ${
                      isMine
                        ? 'bg-gradient-to-br from-[#53169D] to-[#6819C8] text-white rounded-br-sm shadow-[0_8px_22px_rgba(76,29,149,0.2)]'
                        : 'bg-white/95 text-slate-800 border border-[#6819C8]/15 rounded-bl-sm shadow-[0_8px_22px_rgba(76,29,149,0.06)]'
                    }`}
                  >
                    {imagePath && imageUrls[msg.id] && (
                      <button
                        type="button"
                        onClick={() => window.open(imageUrls[msg.id], '_blank', 'noopener,noreferrer')}
                        className="block overflow-hidden rounded-lg focus:outline-none focus:ring-2 focus:ring-white/70"
                        aria-label="Buka foto ukuran penuh"
                      >
                        <img
                          src={imageUrls[msg.id]}
                          alt="Foto dari percakapan booking"
                          loading="lazy"
                          className="max-h-64 max-w-full rounded-lg object-cover"
                        />
                      </button>
                    )}
                    {imagePath && !imageUrls[msg.id] && (
                      <div className="rounded-lg bg-black/5 px-3 py-5 text-center text-[11px] opacity-70">
                        Memuat foto...
                      </div>
                    )}
                    {messageCaption && (
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {messageCaption}
                      </p>
                    )}
                    <div
                      className={`flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                        isMine ? 'text-purple-200' : 'text-slate-400'
                      }`}
                    >
                      <span>{msg.pending ? 'Mengirim...' : timeStr}</span>
                      {isMine && !msg.pending && (
                        msg.is_read ? (
                          <YukuIcon name="checkDouble" className="w-3.5 h-3.5 text-amber-300" variant="plain" />
                        ) : (
                          <YukuIcon name="check" className="w-3.5 h-3.5 text-purple-200" variant="plain" />
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Inline Error */}
        {errorMsg && (
          <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 text-[11px] text-rose-800 flex flex-wrap items-start justify-between gap-2 shrink-0">
            <span className="min-w-0 flex-1 whitespace-normal break-words leading-relaxed">{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="font-bold text-rose-700 hover:underline shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {isReadOnlyChat && (
          <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-3 text-center text-xs text-slate-600">
            Booking ini sudah selesai atau dalam peninjauan. Chat hanya dapat dibaca.
          </div>
        )}

        {/* Message Input Bar */}
        {imagePreviewUrl && (
          <div className="flex shrink-0 items-center gap-2 border-t border-[#6819C8]/10 bg-white px-3 py-2">
            <img src={imagePreviewUrl} alt="Pratinjau foto yang akan dikirim" className="h-12 w-12 rounded-lg object-cover" />
            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600">{selectedImage?.name}</span>
            <button type="button" onClick={() => setSelectedImage(null)} aria-label="Hapus foto pilihan" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <form
          onSubmit={handleSendMessage}
          className="flex shrink-0 items-end gap-2 border-t border-[#6819C8]/15 bg-white/95 px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-10px_30px_rgba(76,29,149,0.06)] backdrop-blur-xl sm:px-3 sm:pb-3 sm:pt-3"
        >
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={migrationMissing || isReadOnlyChat || isSending}
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              event.target.value = '';
              if (!file) return;
              if (!CHAT_IMAGE_TYPES.includes(file.type as (typeof CHAT_IMAGE_TYPES)[number])) {
                setErrorMsg('Format foto harus JPG, PNG, atau WebP.');
                return;
              }
              if (file.size > CHAT_IMAGE_MAX_BYTES) {
                setErrorMsg('Ukuran foto maksimal 5 MB.');
                return;
              }
              setErrorMsg(null);
              setSelectedImage(file);
            }}
          />
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            disabled={migrationMissing || isReadOnlyChat || isSending}
            aria-label="Lampirkan foto"
            title="Lampirkan foto"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E7E7EB] bg-white text-[#6819C8] disabled:opacity-40"
          >
            <ImagePlus className="h-5 w-5" />
          </button>
          <textarea
            rows={1}
            maxLength={1000}
            value={draft}
            disabled={migrationMissing || isReadOnlyChat}
            onChange={(e) => {
              setDraft(e.target.value);
              emitTypingStatus(Boolean(e.target.value.trim()));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage(e);
              }
            }}
            placeholder={`Tulis pesan ke ${partnerName}...`}
            className="max-h-24 min-h-10 flex-1 resize-none rounded-xl border border-[#E7E7EB] bg-[#F7F7F8] px-3 py-2.5 text-sm shadow-inner shadow-slate-900/[0.025] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/30 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isSending || (!draft.trim() && !selectedImage) || migrationMissing || isReadOnlyChat}
            aria-label="Kirim pesan"
            className="flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#53169D] to-[#6819C8] px-3 text-xs font-bold text-white shadow-[0_6px_16px_rgba(76,29,149,0.18)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <YukuIcon name="send" className="w-4 h-4" variant="plain" />
                <span className="hidden sm:inline">Kirim</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
};
