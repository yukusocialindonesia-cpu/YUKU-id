import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type UserRole = 'admin' | 'talent' | 'customer';
export type AccountStatus = 'pending_verification' | 'active' | 'suspended' | 'banned';
export type AdminPermission = 'talent' | 'booking' | 'finance' | 'support';
export type ProviderProfileStatus = 'pending_review' | 'approved' | 'suspended';

export interface MerchantMembership {
  businessId: string;
  businessName: string;
  role: 'owner' | 'manager' | 'staff';
  status: 'active' | 'invited' | 'suspended';
}

/** Server-derived capabilities. Legacy users.role remains for older flows during migration. */
export interface AccountAccessSnapshot {
  accountStatus: AccountStatus;
  capabilities: {
    customer: { available: boolean };
    talent: { status: 'pending_review' | 'approved' } | null;
    professionalProvider: { status: ProviderProfileStatus } | null;
    merchantMemberships: MerchantMembership[];
  };
}

export interface AdminAccess {
  adminLevel: 'super_admin' | 'admin';
  isSuperAdmin: boolean;
  permissions: AdminPermission[];
}

interface AuthContextValue {
  /** Pengguna Supabase saat ini, atau null jika Guest. Hanya valid jika isAuthLoading === false. */
  user: User | null;
  /** Role dari tabel public.users. null untuk Guest atau jika role tidak ditemukan. */
  role: UserRole | null;
  /** Hak menu Admin yang dikonfirmasi database; null berarti tidak punya akses Admin. */
  adminAccess: AdminAccess | null;
  /** Status akun dari public.users. */
  accountStatus: AccountStatus | null;
  /** Kapabilitas multi-profile yang dikonfirmasi server; null jika RPC belum tersedia/gagal. */
  accessSnapshot: AccountAccessSnapshot | null;
  /** true selama sesi DAN role belum selesai dipulihkan. Selama true, jangan render menu apa pun. */
  isAuthLoading: boolean;
  isAuthenticated: boolean;
  signOut: () => Promise<void>;
  /** Muat ulang role (mis. setelah pengguna mendaftar sebagai talent). */
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const normalizeRole = (value: unknown): UserRole | null =>
  value === 'admin' || value === 'talent' || value === 'customer' ? value : null;

const normalizeAccountStatus = (value: unknown): AccountStatus | null =>
  value === 'pending_verification' || value === 'active' || value === 'suspended' || value === 'banned' ? value : null;

const normalizeAccessSnapshot = (value: unknown): AccountAccessSnapshot | null => {
  if (!value || typeof value !== 'object') return null;
  const snapshot = value as { accountStatus?: unknown; capabilities?: unknown };
  const accountStatus = normalizeAccountStatus(snapshot.accountStatus);
  if (!accountStatus || !snapshot.capabilities || typeof snapshot.capabilities !== 'object') return null;
  const capabilities = snapshot.capabilities as {
    customer?: { available?: unknown };
    talent?: { status?: unknown } | null;
    professionalProvider?: { status?: unknown } | null;
    merchantMemberships?: unknown;
  };
  const talentStatus = capabilities.talent?.status;
  const professionalStatus = capabilities.professionalProvider?.status;
  const merchantMemberships = Array.isArray(capabilities.merchantMemberships)
    ? capabilities.merchantMemberships.flatMap((item): MerchantMembership[] => {
        if (!item || typeof item !== 'object') return [];
        const membership = item as Record<string, unknown>;
        if (
          typeof membership.businessId !== 'string' ||
          typeof membership.businessName !== 'string' ||
          !['owner', 'manager', 'staff'].includes(String(membership.role)) ||
          !['active', 'invited', 'pending_invitation', 'suspended'].includes(String(membership.status))
        ) return [];
        return [{
          businessId: membership.businessId,
          businessName: membership.businessName,
          role: membership.role as MerchantMembership['role'],
          status: membership.status === 'pending_invitation'
            ? 'invited'
            : membership.status as MerchantMembership['status'],
        }];
      })
    : [];
  return {
    accountStatus,
    capabilities: {
      customer: { available: capabilities.customer?.available === true },
      talent: talentStatus === 'approved' || talentStatus === 'pending_review'
        ? { status: talentStatus }
        : null,
      professionalProvider: professionalStatus === 'approved' || professionalStatus === 'pending_review' || professionalStatus === 'suspended'
        ? { status: professionalStatus }
        : null,
      merchantMemberships,
    },
  };
};

const multiProfileSnapshotEnabled = import.meta.env.VITE_ENABLE_MULTI_PROFILE_ACCESS !== 'false';

async function fetchAccessSnapshot(accountStatus: AccountStatus | null): Promise<AccountAccessSnapshot | null> {
  // Hanya mode kompatibilitas eksplisit yang boleh memakai navigasi role lama.
  if (!multiProfileSnapshotEnabled) return null;

  const denyUnverifiedCapabilities = (): AccountAccessSnapshot => ({
    accountStatus: normalizeAccountStatus(accountStatus) ?? 'pending_verification',
    capabilities: {
      customer: { available: false },
      talent: null,
      professionalProvider: null,
      merchantMemberships: [],
    },
  });

  try {
    const { data, error } = await supabase.rpc('get_my_account_access_snapshot');
    if (error) throw error;
    // Respons kosong/tidak valid tidak boleh mengaktifkan fallback role lama.
    return normalizeAccessSnapshot(data) ?? denyUnverifiedCapabilities();
  } catch (error) {
    // Production sudah memiliki RPC ini. Jika gagal, cabut capability client sampai verifikasi pulih.
    console.warn('YUKU: snapshot multi-profile gagal diverifikasi; akses capability ditutup sementara', error);
    return denyUnverifiedCapabilities();
  }
}

const normalizeAdminAccess = (value: unknown): AdminAccess | null => {
  if (!value || typeof value !== 'object') return null;
  const access = value as { is_admin?: boolean; is_super_admin?: boolean; permissions?: unknown };
  if (access.is_admin !== true) return null;
  const allowed = new Set<AdminPermission>(['talent', 'booking', 'finance', 'support']);
  const permissions = Array.isArray(access.permissions)
    ? access.permissions.filter((item): item is AdminPermission => typeof item === 'string' && allowed.has(item as AdminPermission))
    : [];
  const isSuperAdmin = access.is_super_admin === true;
  if (isSuperAdmin) {
    return { adminLevel: 'super_admin', isSuperAdmin: true, permissions: ['talent', 'booking', 'finance', 'support'] };
  }
  return { adminLevel: 'admin', isSuperAdmin: false, permissions };
};

async function fetchAdminAccess(): Promise<AdminAccess | null> {
  try {
    const { data, error } = await supabase.rpc('get_admin_access');
    if (error) throw error;
    return normalizeAdminAccess(data);
  } catch (error) {
    console.error('YUKU: gagal memuat izin Admin', error);
    return null;
  }
}

async function fetchUserAccess(userId: string): Promise<{ role: UserRole | null; accountStatus: AccountStatus | null; accessSnapshot: AccountAccessSnapshot | null; verified: boolean }> {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('role,account_status')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    const accessSnapshot = await fetchAccessSnapshot(normalizeAccountStatus(data?.account_status));
    return {
      role: normalizeRole(data?.role),
      accountStatus: normalizeAccountStatus(data?.account_status),
      accessSnapshot,
      verified: true,
    };
  } catch (error) {
    console.error('YUKU: gagal memverifikasi status dan role pengguna', error);
    // Gangguan jaringan/database bukan bukti bahwa akun dinonaktifkan.
    // Pertahankan sesi autentikasi, tetapi cabut akses berbasis role sampai verifikasi berhasil.
    return { role: null, accountStatus: null, accessSnapshot: null, verified: false };
  }
}

/**
 * SATU-SATUNYA tempat aplikasi memeriksa sesi Supabase.
 * Komponen lain wajib memakai useAuth(), bukan supabase.auth.getSession() / onAuthStateChange().
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [adminAccess, setAdminAccess] = useState<AdminAccess | null>(null);
  const [accountStatus, setAccountStatus] = useState<AccountStatus | null>(null);
  const [accessSnapshot, setAccessSnapshot] = useState<AccountAccessSnapshot | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  // Menghindari state usang saat dua pemuatan role bertumpuk.
  const requestIdRef = useRef(0);
  const currentUserIdRef = useRef<string | null>(null);
  // Mencegah hasil getSession() awal yang terlambat menimpa event auth yang lebih baru.
  const authEventVersionRef = useRef(0);

  const applySession = useCallback(async (nextUser: User | null, forceRoleReload = false) => {
    const requestId = ++requestIdRef.current;
    const authEventVersion = authEventVersionRef.current;

    if (!nextUser) {
      currentUserIdRef.current = null;
      setUser(null);
      setRole(null);
      setAdminAccess(null);
      setAccountStatus(null);
      setAccessSnapshot(null);
      setIsAuthLoading(false);
      return;
    }

    const sameUser = currentUserIdRef.current === nextUser.id;

    // TOKEN_REFRESHED / SIGNED_IN yang berulang untuk user yang sama:
    // jangan kembali ke loading dan jangan muat ulang role (mencegah flicker).
    if (sameUser && !forceRoleReload) {
      setUser((prev) => (prev && prev.id === nextUser.id ? prev : nextUser));
      return;
    }

    currentUserIdRef.current = nextUser.id;
    if (!sameUser) {
      // Jangan biarkan role, izin, atau identitas akun sebelumnya tampil selama
      // profil akun baru sedang diverifikasi.
      setIsAuthLoading(true);
      setUser(null);
      setRole(null);
      setAdminAccess(null);
      setAccountStatus(null);
      setAccessSnapshot(null);
    }

    const nextAccess = await fetchUserAccess(nextUser.id);
    if (requestId !== requestIdRef.current || authEventVersion !== authEventVersionRef.current) return;

    if (!nextAccess.verified) {
      setUser(nextUser);
      setRole(null);
      setAdminAccess(null);
      setAccountStatus(null);
      setAccessSnapshot(null);
      setIsAuthLoading(false);
      return;
    }

    const nextRole = nextAccess.role;
    const nextAdminAccess = nextRole === 'admin' ? await fetchAdminAccess() : null;
    if (requestId !== requestIdRef.current || authEventVersion !== authEventVersionRef.current) return;

    if (nextAccess.accountStatus !== 'active' && nextAccess.accountStatus !== 'pending_verification') {
      // Tolak sesi jika akun dibatasi, record tidak ada, atau status gagal diverifikasi.
      await supabase.auth.signOut({ scope: 'global' });
      if (requestId !== requestIdRef.current || authEventVersion !== authEventVersionRef.current) return;
      currentUserIdRef.current = null;
      setUser(null);
      setRole(null);
      setAdminAccess(null);
      setAccountStatus(nextAccess.accountStatus);
      setAccessSnapshot(null);
      setIsAuthLoading(false);
      return;
    }

    setUser(nextUser);
    setRole(nextRole);
    setAdminAccess(nextAdminAccess);
    setAccountStatus(nextAccess.accountStatus);
    setAccessSnapshot(nextAccess.accessSnapshot);
    setIsAuthLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;

    // Pemulihan awal dari localStorage. Event auth yang lebih baru membatalkan snapshot ini.
    const initialAuthEventVersion = authEventVersionRef.current;
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (isMounted && authEventVersionRef.current === initialAuthEventVersion) {
          void applySession(session?.user ?? null);
        }
      })
      .catch((error) => {
        console.error('YUKU: gagal memulihkan sesi', error);
        if (isMounted && authEventVersionRef.current === initialAuthEventVersion) {
          void applySession(null);
        }
      });

    // Perubahan berikutnya (login, logout, refresh token).
    // Callback TIDAK boleh await panggilan Supabase secara langsung (risiko deadlock),
    // jadi pekerjaan ditunda dengan setTimeout.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return; // pemulihan awal ditangani getSession()
      authEventVersionRef.current += 1;
      window.setTimeout(() => {
        if (!isMounted) return;
        void applySession(
          session?.user ?? null,
          event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED',
        );
      }, 0);
    });

    // Muat ulang status akun dan izin saat aplikasi kembali aktif.
    // visibilitychange juga mencakup resume WebView Android ketika tab kembali terlihat.
    const refreshAccessWhenActive = () => {
      if (!isMounted || document.visibilityState === 'hidden') return;
      const authEventVersion = authEventVersionRef.current;
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (isMounted && authEventVersionRef.current === authEventVersion) {
          void applySession(session?.user ?? null, true);
        }
      }).catch((error) => {
        console.error('YUKU: gagal memperbarui status akun saat aplikasi aktif', error);
      });
    };
    window.addEventListener('focus', refreshAccessWhenActive);
    document.addEventListener('visibilitychange', refreshAccessWhenActive);

    return () => {
      isMounted = false;
      window.removeEventListener('focus', refreshAccessWhenActive);
      document.removeEventListener('visibilitychange', refreshAccessWhenActive);
      subscription.unsubscribe();
    };
  }, [applySession]);

  const signOut = useCallback(async () => {
    // Remove this account's push association before the Supabase session is revoked.
    // A push cleanup failure must never trap the user in a signed-in session.
    try {
      const nativePush = await import('../lib/nativePush');
      if (nativePush.isNativePushPlatform()) {
        const result = await nativePush.disableNativeYukuPush();
        if (!result.ok) console.warn('YUKU: native push server cleanup was incomplete:', result.message);
      } else {
        const webPush = await import('../lib/webPush');
        const result = await webPush.disableYukuPush();
        if (!result.ok) console.warn('YUKU: web push server cleanup was incomplete:', result.message);
      }
    } catch (error) {
      console.warn('YUKU: push cleanup failed before sign-out; continuing with account logout.', error);
    }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    await applySession(null);
  }, [applySession]);

  const refreshRole = useCallback(async () => {
    const authEventVersion = authEventVersionRef.current;
    const { data: { session } } = await supabase.auth.getSession();
    if (authEventVersionRef.current !== authEventVersion) return;
    await applySession(session?.user ?? null, true);
  }, [applySession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role,
      adminAccess,
      accountStatus,
      accessSnapshot,
      isAuthLoading,
      isAuthenticated: Boolean(user),
      signOut,
      refreshRole,
    }),
    [user, role, adminAccess, accountStatus, accessSnapshot, isAuthLoading, signOut, refreshRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthProvider>');
  return ctx;
}
