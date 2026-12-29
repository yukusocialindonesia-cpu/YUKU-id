import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const allowedOrigins = new Set([
  'https://yukupriends.my.id',
  'https://www.yukupriends.my.id',
  'https://yuku-friends.yukusocial-indonesia.workers.dev',
  'http://localhost:5173',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost',
]);

const corsHeadersFor = (origin: string | null): HeadersInit => ({
  ...(origin && allowedOrigins.has(origin)
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    : {}),
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
});

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  if (origin && !allowedOrigins.has(origin)) {
    return new Response('Origin tidak diizinkan.', {
      status: 403,
      headers: { Vary: 'Origin' },
    });
  }
  const corsHeaders = corsHeadersFor(origin);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method tidak diizinkan.' }, 405);

  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'Sesi login diperlukan.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: 'Konfigurasi layanan akun belum lengkap.' }, 500);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const token = authorization.slice('Bearer '.length);
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: 'Sesi login tidak valid.' }, 401);

    const { data: actor, error: actorError } = await serviceClient
      .from('users')
      .select('account_status')
      .eq('id', authData.user.id)
      .maybeSingle();
    if (actorError || actor?.account_status !== 'active') {
      return json({ error: 'Akun Admin tidak aktif. Akses pengelolaan akun ditolak.' }, 403);
    }

    const { data: access, error: accessError } = await userClient.rpc('get_admin_access');
    if (accessError || access?.is_super_admin !== true) {
      return json({ error: 'Akses ditolak. Hanya Super Admin yang dapat mengelola akun Customer dan Talent.' }, 403);
    }

    const body = await req.json().catch(() => null);
    if (body?.action === 'list') {
      const requestedPage = Number(body?.page);
      const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
      const pageSize = 50;
      const from = (page - 1) * pageSize;
      if (!Number.isSafeInteger(from) || from > 2_000_000) {
        return json({ error: 'Nomor halaman tidak valid.' }, 400);
      }
      const { data: accounts, error, count } = await serviceClient
        .from('users')
        .select('id,email,full_name,phone_number,role,account_status,created_at', { count: 'exact' })
        .in('role', ['customer', 'talent'])
        .is('deleted_at', null)
        .not('email', 'like', 'deleted+%@accounts.yuku.invalid')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error || count === null) return json({ error: 'Daftar akun gagal dimuat.' }, 500);
      return json({
        success: true,
        accounts: accounts || [],
        pagination: { page, pageSize, total: count, totalPages: Math.ceil(count / pageSize) },
      });
    }

    if (body?.action === 'delete_one') {
      const targetUserId = typeof body.userId === 'string' ? body.userId : '';
      const confirmation = typeof body.confirmation === 'string' ? body.confirmation.trim() : '';
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(targetUserId)) {
        return json({ error: 'ID akun tidak valid.' }, 400);
      }
      if (targetUserId === authData.user.id) {
        return json({ error: 'Super Admin tidak dapat menghapus akunnya sendiri.' }, 400);
      }

      const { data: target, error: targetError } = await serviceClient
        .from('users')
        .select('id,email,role,deleted_at')
        .eq('id', targetUserId)
        .maybeSingle();
      if (targetError) return json({ error: 'Data akun target gagal diverifikasi.' }, 500);
      if (!target || target.deleted_at || !['customer', 'talent'].includes(target.role)) {
        return json({ error: 'Akun Customer/Talent tidak ditemukan.' }, 404);
      }
      if (confirmation !== `HAPUS ${target.email}`) {
        return json({ error: 'Konfirmasi penghapusan tidak cocok.' }, 400);
      }

      // The database RPC atomically disables login and anonymizes the account.
      // It intentionally preserves all booking, payment, refund, cancellation,
      // payout, referral and audit history instead of deleting FK-dependent rows.
      const { data: purgeResult, error: purgeError } = await serviceClient.rpc(
        'purge_customer_talent_account',
        { p_actor_id: authData.user.id, p_user_id: targetUserId },
      );
      if (purgeError || purgeResult?.success !== true || purgeResult?.deleted_accounts !== 1) {
        const message = purgeError?.message || 'Proses anonimisasi akun tidak selesai.';
        const isSafetyBlock = purgeError?.code === 'P0001';
        return json({ success: false, blocked: isSafetyBlock, error: message }, isSafetyBlock ? 200 : 409);
      }

      const cleanupFailures: string[] = [];
      const storageCleanup = purgeResult.storage_cleanup;

      // Remove only user-owned presentation/media files. Never sweep payment,
      // payout, project-deliverable, chat, or business evidence buckets.
      const removeUserFolder = async (bucket: string) => {
        const prefix = `${targetUserId}/`;
        const pageSize = 100;
        let offset = 0;
        const paths: string[] = [];

        while (true) {
          const { data, error: listError } = await serviceClient.storage
            .from(bucket)
            .list(targetUserId, { limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' } });
          if (listError) throw listError;
          const entries = data || [];
          for (const entry of entries) {
            // Storage list returns folders without an id; recursively enumerate them.
            if (!entry.id && !entry.metadata) {
              const nestedPrefix = `${prefix}${entry.name}/`;
              const nested = await listUserFolderObjects(bucket, nestedPrefix);
              paths.push(...nested);
            } else {
              paths.push(`${prefix}${entry.name}`);
            }
          }
          if (entries.length < pageSize) break;
          offset += entries.length;
        }

        for (let index = 0; index < paths.length; index += 100) {
          const batch = paths.slice(index, index + 100).filter((path) => path.startsWith(prefix));
          if (batch.length === 0) continue;
          const { error: removeError } = await serviceClient.storage.from(bucket).remove(batch);
          if (removeError) throw removeError;
        }
      };

      const listUserFolderObjects = async (bucket: string, prefix: string): Promise<string[]> => {
        const folder = prefix.replace(/\/$/, '');
        const { data, error } = await serviceClient.storage
          .from(bucket)
          .list(folder, { limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } });
        if (error) throw error;
        const objects: string[] = [];
        for (const entry of data || []) {
          if (!entry.id && !entry.metadata) {
            objects.push(...await listUserFolderObjects(bucket, `${prefix}${entry.name}/`));
          } else {
            objects.push(`${prefix}${entry.name}`);
          }
        }
        return objects;
      };

      // Exact identity paths are returned by the transactional purge RPC.
      if (storageCleanup?.bucket && Array.isArray(storageCleanup.paths) && storageCleanup.paths.length > 0) {
        const paths = storageCleanup.paths.filter((path: unknown): path is string =>
          typeof path === 'string' && path.length > 0 && !path.startsWith('/') && !path.includes('..'),
        );
        const { error: identityStorageError } = await serviceClient.storage.from(storageCleanup.bucket).remove(paths);
        if (identityStorageError) cleanupFailures.push('ktp-documents');
      }

      for (const bucket of ['avatars', 'portfolios', 'talent-media']) {
        try {
          await removeUserFolder(bucket);
        } catch (_cleanupError) {
          cleanupFailures.push(bucket);
        }
      }

      const storageCleanupWarning = cleanupFailures.length > 0
        ? ` File pribadi pada bucket ${cleanupFailures.join(', ')} perlu dibersihkan ulang oleh Admin.`
        : '';

      return json({
        success: true,
        message: storageCleanupWarning
          ? `Akun ${target.email} berhasil dianonimkan dan riwayat tetap tersimpan.${storageCleanupWarning}`
          : `Akun ${target.email} berhasil dianonimkan. File identitas dan media profil pribadi telah dibersihkan; bukti transaksi tetap dipertahankan.`,
        partial: cleanupFailures.length > 0,
        storageCleanupFailures: cleanupFailures,
      });
    }

    if (body?.action !== 'set_status') return json({ error: 'Aksi tidak dikenal.' }, 400);
    const targetUserId = typeof body.userId === 'string' ? body.userId : '';
    const nextStatus = body.status;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(targetUserId)) return json({ error: 'ID akun tidak valid.' }, 400);
    if (targetUserId === authData.user.id) return json({ error: 'Super Admin tidak dapat mengubah status akunnya sendiri dari menu ini.' }, 400);
    if (nextStatus !== 'active' && nextStatus !== 'suspended') return json({ error: 'Status tujuan tidak valid.' }, 400);
    if (reason.length < 5 || reason.length > 500) return json({ error: 'Alasan wajib diisi (5–500 karakter).' }, 400);

    const { data: target, error: targetError } = await serviceClient
      .from('users')
      .select('id,email,role,account_status')
      .eq('id', targetUserId)
      .maybeSingle();
    if (targetError) return json({ error: 'Data akun target gagal diverifikasi.' }, 500);
    if (!target || !['customer', 'talent'].includes(target.role)) {
      return json({ error: 'Akun Customer/Talent tidak ditemukan.' }, 404);
    }
    if (target.account_status === nextStatus) return json({ error: 'Akun sudah memiliki status tersebut.' }, 409);
    if (target.account_status === 'banned') return json({ error: 'Akun yang diblokir permanen tidak dapat diaktifkan dari menu ini.' }, 403);
    // Reactivation is only a recovery path for a previously suspended account.
    // Never use this endpoint to bypass the initial identity-verification flow.
    if (nextStatus === 'active' && target.account_status !== 'suspended') {
      return json({ error: 'Hanya akun yang sebelumnya dinonaktifkan yang dapat diaktifkan kembali dari menu ini.' }, 403);
    }

    // Update database status first with an optimistic status check.
    // Auth and audit changes are compensated if a later step fails.
    const { data: updatedRows, error: updateError } = await serviceClient
      .from('users')
      .update({ account_status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', targetUserId)
      .eq('account_status', target.account_status)
      .select('id');
    if (updateError) return json({ error: 'Status database gagal diperbarui.' }, 500);
    if (!updatedRows?.length) return json({ error: 'Status akun berubah oleh proses lain. Muat ulang daftar akun.' }, 409);

    const nextBanDuration = nextStatus === 'suspended' ? '876000h' : 'none';
    const previousBanDuration = target.account_status === 'suspended' ? '876000h' : 'none';
    const { error: authUpdateError } = await serviceClient.auth.admin.updateUserById(targetUserId, {
      ban_duration: nextBanDuration,
    });
    if (authUpdateError) {
      const { error: rollbackError } = await serviceClient
        .from('users')
        .update({ account_status: target.account_status, updated_at: new Date().toISOString() })
        .eq('id', targetUserId)
        .eq('account_status', nextStatus);
      return json({
        error: rollbackError
          ? 'Perubahan status Auth gagal dan pemulihan status database juga gagal. Akun perlu pemeriksaan manual segera.'
          : 'Perubahan status Auth gagal. Status database telah dikembalikan ke kondisi sebelumnya.',
      }, 500);
    }

    const { error: auditError } = await serviceClient.from('admin_audit_logs').insert({
      admin_user_id: authData.user.id,
      action_type: nextStatus === 'suspended' ? 'customer_talent_account_suspended' : 'customer_talent_account_reactivated',
      target_table: 'public.users',
      target_id: targetUserId,
      old_data: { account_status: target.account_status },
      new_data: { account_status: nextStatus, reason },
    });
    if (auditError) {
      const [authRollback, dbRollback] = await Promise.all([
        serviceClient.auth.admin.updateUserById(targetUserId, { ban_duration: previousBanDuration }),
        serviceClient
          .from('users')
          .update({ account_status: target.account_status, updated_at: new Date().toISOString() })
          .eq('id', targetUserId)
          .eq('account_status', nextStatus),
      ]);
      const rollbackFailed = Boolean(authRollback.error || dbRollback.error);
      return json({
        error: rollbackFailed
          ? 'Audit log gagal dan pemulihan status tidak lengkap. Akun perlu pemeriksaan manual segera.'
          : 'Audit log gagal disimpan. Perubahan status dan Auth telah dikembalikan ke kondisi sebelumnya.',
      }, 500);
    }

    return json({
      success: true,
      message: nextStatus === 'suspended'
        ? 'Akun dinonaktifkan dan login baru serta perpanjangan sesi diblokir. Sesi yang sedang aktif akan berakhir saat access token kedaluwarsa.'
        : 'Akun diaktifkan kembali. Pengguna dapat login lagi.',
    });
  } catch (_error) {
    return json({ error: 'Terjadi kesalahan saat mengelola akun.' }, 500);
  }
});
