import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const countRows = async (query: any) => {
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
};

Deno.serve(async (req: Request) => {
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
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(targetUserId)) return json({ error: 'ID akun tidak valid.' }, 400);
      if (targetUserId === authData.user.id) return json({ error: 'Super Admin tidak dapat menghapus akunnya sendiri.' }, 400);

      const { data: target, error: targetError } = await serviceClient
        .from('users')
        .select('id,email,role')
        .eq('id', targetUserId)
        .maybeSingle();
      if (targetError) return json({ error: 'Data akun target gagal diverifikasi.' }, 500);
      if (!target || !['customer', 'talent'].includes(target.role)) {
        return json({ error: 'Akun Member/Talent tidak ditemukan atau tidak dapat dihapus.' }, 404);
      }
      if (body.confirmation !== `HAPUS ${target.email}`) {
        return json({ error: 'Konfirmasi tidak cocok. Tidak ada data yang dihapus.' }, 400);
      }

      try {
        // Enforce financial, booking, dispute, and payout blockers on the server.
        // The client-side preflight is informational and is never trusted for authorization.
        const isTalent = target.role === 'talent';
        const activeBookingStatuses = ['pending_payment', 'paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'disputed_hold'];
        const pendingPaymentStatuses = ['pending', 'settled_held', 'disputed_hold'];
        const pendingPayoutStatuses = ['requested', 'processing'];
        const pendingRefundStatuses = ['requested', 'approved'];
        const activeReportStatuses = ['open', 'investigating'];
        const activeEarningStatuses = ['held_in_escrow', 'disputed_hold', 'available_for_payout', 'partially_paid_out'];
        const [
          activeBookings, pendingPayments, pendingPayouts, pendingRefunds, activeReports,
          pendingRewards, affiliateEarnings, outstandingTalentEarnings, reservedAllocations,
        ] = await Promise.all([
          countRows(serviceClient.from('bookings').select('id', { count: 'exact', head: true }).or(`customer_id.eq.${targetUserId},talent_id.eq.${targetUserId}`).in('status', activeBookingStatuses)),
          countRows(serviceClient.from('payments').select('id,bookings!inner(customer_id,talent_id)', { count: 'exact', head: true }).eq(isTalent ? 'bookings.talent_id' : 'bookings.customer_id', targetUserId).in('payment_status', pendingPaymentStatuses)),
          isTalent ? countRows(serviceClient.from('payout_requests').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId).in('payout_status', pendingPayoutStatuses)) : Promise.resolve(0),
          countRows(serviceClient.from('refunds').select('id,bookings!inner(customer_id,talent_id)', { count: 'exact', head: true }).eq(isTalent ? 'bookings.talent_id' : 'customer_id', targetUserId).in('status', pendingRefundStatuses)),
          countRows(serviceClient.from('reports_complaints').select('id', { count: 'exact', head: true }).or(`reporter_id.eq.${targetUserId},reported_user_id.eq.${targetUserId}`).in('status', activeReportStatuses)),
          countRows(serviceClient.from('referral_rewards').select('id', { count: 'exact', head: true }).eq('referrer_id', targetUserId).eq('status', 'pending_completion')),
          isTalent ? countRows(serviceClient.from('talent_affiliate_earnings').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId).in('status', activeEarningStatuses)) : Promise.resolve(0),
          isTalent ? countRows(serviceClient.from('talent_earnings').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId).in('status', activeEarningStatuses)) : Promise.resolve(0),
          isTalent ? countRows(serviceClient.from('payout_earnings_allocations').select('id,talent_earnings!inner(talent_id)', { count: 'exact', head: true }).eq('talent_earnings.talent_id', targetUserId).eq('status', 'reserved')) : Promise.resolve(0),
        ]);
        const blockers = activeBookings + pendingPayments + pendingPayouts + pendingRefunds + activeReports +
          pendingRewards + affiliateEarnings + outstandingTalentEarnings + reservedAllocations;
        if (blockers > 0) {
          return json({ error: 'Akun belum dapat dihapus karena masih memiliki booking, transaksi, sengketa, reward, atau payout yang belum selesai. Selesaikan kewajiban tersebut terlebih dahulu.', blockers }, 409);
        }

        const { data: cleanupPlan, error: planError } = await serviceClient.rpc('get_bulk_customer_talent_cleanup_plan');
        if (planError || !cleanupPlan) throw planError || new Error('Status pembersihan tidak dapat diverifikasi.');
        if (Array.isArray(cleanupPlan.pending_auth_user_ids) && cleanupPlan.pending_auth_user_ids.length > 0) {
          return json({ error: 'Ada proses penghapusan sebelumnya yang belum selesai. Selesaikan finalisasi tertunda melalui Audit semua akun terlebih dahulu.' }, 409);
        }

        const { data: storagePlan, error: filesError } = await serviceClient.rpc('get_customer_talent_account_storage_plan', {
          p_user_id: targetUserId,
        });
        if (filesError || !storagePlan || !Array.isArray(storagePlan.storage_objects)) {
          throw filesError || new Error('Inventaris file akun tidak tersedia.');
        }
        const allowedBuckets = ['avatars', 'ktp-documents', 'talent-media', 'qris-payment-proofs'];
        const ownedFiles = storagePlan.storage_objects as Array<{ bucket: string; path: string }>;

        const { data: purgeResult, error: purgeError } = await serviceClient.rpc('purge_bulk_customer_talent_accounts', {
          p_actor_id: authData.user.id,
          p_expected_user_ids: [targetUserId],
        });
        const blockedByHistory = /Pembersihan diblokir:/.test(purgeError?.message || '');
        if (purgeError || !purgeResult?.success) {
          return json({
            error: blockedByHistory
              ? 'Akun tidak dapat dihapus karena masih memiliki riwayat marketplace atau keuangan.'
              : 'Penghapusan database gagal dan transaksinya dibatalkan. File dan login belum disentuh.',
            ...(blockedByHistory ? {} : { detail: purgeError?.message || 'Penghapusan tidak terkonfirmasi.' }),
          }, blockedByHistory ? 409 : 500);
        }

        const grouped = new Map<string, string[]>();
        for (const file of ownedFiles || []) {
          if (!allowedBuckets.includes(file.bucket) || !file.path) throw new Error('Daftar file akun tidak valid.');
          const paths = grouped.get(file.bucket) || [];
          paths.push(file.path);
          grouped.set(file.bucket, paths);
        }
        for (const [bucket, paths] of grouped.entries()) {
          for (let offset = 0; offset < paths.length; offset += 100) {
            const { error: storageError } = await serviceClient.storage.from(bucket).remove(paths.slice(offset, offset + 100));
            if (storageError) {
              return json({ error: 'Data database akun sudah dihapus, tetapi sebagian file belum terhapus. Jalankan Audit semua akun untuk melanjutkan finalisasi.', cleanup_log_id: purgeResult.cleanup_log_id }, 500);
            }
          }
        }

        const { error: authDeleteError } = await serviceClient.auth.admin.deleteUser(targetUserId);
        if (authDeleteError && !/not found|user does not exist|user not found/i.test(authDeleteError.message || '')) {
          return json({ error: 'Data akun dan file sudah dihapus, tetapi login Auth belum selesai dihapus. Jalankan Audit semua akun untuk melanjutkan finalisasi.', cleanup_log_id: purgeResult.cleanup_log_id }, 500);
        }

        const { data: auditRow, error: auditReadError } = await serviceClient
          .from('admin_audit_logs')
          .select('new_data')
          .eq('id', purgeResult.cleanup_log_id)
          .maybeSingle();
        if (auditReadError || !auditRow) throw auditReadError || new Error('Catatan audit penghapusan tidak ditemukan.');
        const { error: auditUpdateError } = await serviceClient
          .from('admin_audit_logs')
          .update({ new_data: { ...(auditRow.new_data || {}), auth_cleanup_complete: true, auth_cleanup_completed_at: new Date().toISOString(), deletion_scope: 'single_account' } })
          .eq('id', purgeResult.cleanup_log_id);
        if (auditUpdateError) throw auditUpdateError;

        return json({ success: true, deleted_accounts: 1, message: `Akun ${target.email} dan data terkait berhasil dihapus. Akun lain tetap aman.` });
      } catch (_error) {
        return json({ error: 'Penghapusan akun tidak selesai. Tidak ada akun lain yang diproses.' }, 500);
      }
    }

    if (body?.action === 'bulk_delete') {
      if (body?.confirmation !== 'HAPUS SEMUA MEMBER & TALENT') {
        return json({ error: 'Konfirmasi tidak cocok. Tidak ada data yang dihapus.' }, 400);
      }

      try {
        const { data: plan, error: planError } = await serviceClient.rpc('get_bulk_customer_talent_cleanup_plan');
        if (planError || !plan || !Array.isArray(plan.user_ids)) throw planError || new Error('Rencana pembersihan tidak tersedia.');

        const pendingAuthIds = Array.isArray(plan.pending_auth_user_ids) ? plan.pending_auth_user_ids as string[] : [];
        const pendingLogId = typeof plan.pending_log_id === 'string' ? plan.pending_log_id : null;

        // Resume an earlier cross-service cleanup before starting a new account batch.
        if (pendingAuthIds.length > 0 && pendingLogId) {
          const pendingStorageObjects = Array.isArray(plan.storage_objects) ? plan.storage_objects as Array<{ bucket: string; path: string }> : [];
          const pendingGrouped = new Map<string, string[]>();
          for (const object of pendingStorageObjects) {
            if (!['avatars', 'ktp-documents', 'talent-media', 'qris-payment-proofs'].includes(object.bucket) || !object.path) {
              throw new Error('Daftar file tertunda tidak valid.');
            }
            const paths = pendingGrouped.get(object.bucket) || [];
            paths.push(object.path);
            pendingGrouped.set(object.bucket, paths);
          }
          for (const [bucket, paths] of pendingGrouped.entries()) {
            for (let offset = 0; offset < paths.length; offset += 100) {
              const { error: storageError } = await serviceClient.storage.from(bucket).remove(paths.slice(offset, offset + 100));
              if (storageError) return json({ error: 'Pembersihan file tertunda belum selesai. Jalankan ulang setelah kendala Storage diperbaiki.' }, 500);
            }
          }

          let deletedAuthUsers = 0;
          for (const userId of pendingAuthIds) {
            const { error: deleteAuthError } = await serviceClient.auth.admin.deleteUser(userId);
            if (deleteAuthError && !/not found|user does not exist|user not found/i.test(deleteAuthError.message || '')) {
              return json({ error: 'Finalisasi login Auth belum selesai. Jalankan ulang untuk melanjutkan.', deleted_auth_users_before_error: deletedAuthUsers }, 500);
            }
            if (!deleteAuthError) deletedAuthUsers += 1;
          }
          const { data: logRow, error: logReadError } = await serviceClient
            .from('admin_audit_logs')
            .select('new_data')
            .eq('id', pendingLogId)
            .maybeSingle();
          if (logReadError || !logRow) throw logReadError || new Error('Catatan audit proses tidak ditemukan.');
          const { error: logUpdateError } = await serviceClient
            .from('admin_audit_logs')
            .update({ new_data: { ...(logRow.new_data || {}), auth_cleanup_complete: true, auth_cleanup_completed_at: new Date().toISOString() } })
            .eq('id', pendingLogId);
          if (logUpdateError) throw logUpdateError;
          return json({
            success: true,
            deleted_accounts: 0,
            finalized_auth_users: pendingAuthIds.length,
            message: 'Finalisasi penghapusan login yang tertunda berhasil dilanjutkan. Jalankan audit ulang untuk akun baru jika masih ada.',
          });
        }

        const targetIds = plan.user_ids as string[];
        const expectedIds = Array.isArray(body?.expectedUserIds) ? body.expectedUserIds as string[] : [];
        const normalizedExpected = [...expectedIds].sort();
        const normalizedCurrent = [...targetIds].sort();
        if (JSON.stringify(normalizedExpected) !== JSON.stringify(normalizedCurrent)) {
          return json({ error: 'Daftar akun berubah sejak audit. Jalankan audit ulang sebelum menghapus.' }, 409);
        }
        if (targetIds.length === 0) {
          return json({ success: true, deleted_accounts: 0, message: 'Tidak ada akun Member/Talent yang tersisa.' });
        }

        const storageObjects = Array.isArray(plan.storage_objects) ? plan.storage_objects as Array<{ bucket: string; path: string }> : [];
        for (const object of storageObjects) {
          if (!['avatars', 'ktp-documents', 'talent-media', 'qris-payment-proofs'].includes(object.bucket) || !object.path) {
            throw new Error('Daftar file target tidak valid. Pembersihan dibatalkan.');
          }
        }

        const { data: purgeResult, error: purgeError } = await serviceClient.rpc('purge_bulk_customer_talent_accounts', {
          p_actor_id: authData.user.id,
          p_expected_user_ids: targetIds,
        });
        const blockedByHistory = /Pembersihan diblokir:/.test(purgeError?.message || '');
        if (purgeError || !purgeResult?.success) {
          return json({
            error: blockedByHistory
              ? 'Penghapusan diblokir karena akun masih memiliki riwayat marketplace atau keuangan.'
              : 'Penghapusan database gagal dan transaksinya dibatalkan. File belum disentuh.',
            ...(blockedByHistory ? {} : { database_error: purgeError?.message || 'Penghapusan database tidak terkonfirmasi.' }),
          }, blockedByHistory ? 409 : 500);
        }

        // Remove owned files only after the database transaction commits. If this stage
        // fails, the audit record retains target IDs and a retry discovers remaining files.
        let deletedFiles = 0;
        const grouped = new Map<string, string[]>();
        for (const object of storageObjects) {
          const paths = grouped.get(object.bucket) || [];
          paths.push(object.path);
          grouped.set(object.bucket, paths);
        }
        for (const [bucket, paths] of grouped.entries()) {
          for (let offset = 0; offset < paths.length; offset += 100) {
            const batch = paths.slice(offset, offset + 100);
            const { error: storageError } = await serviceClient.storage.from(bucket).remove(batch);
            if (storageError) {
              return json({
                error: 'Database sudah dibersihkan, tetapi sebagian file belum terhapus. Jalankan ulang untuk melanjutkan pembersihan file dan login.',
                deleted_files_before_error: deletedFiles,
                cleanup_log_id: purgeResult.cleanup_log_id,
              }, 500);
            }
            deletedFiles += batch.length;
          }
        }

        let deletedAuthUsers = 0;
        for (const userId of targetIds) {
          const { error: deleteAuthError } = await serviceClient.auth.admin.deleteUser(userId);
          if (deleteAuthError && !/not found|user does not exist|user not found/i.test(deleteAuthError.message || '')) {
            return json({
              error: 'Database sudah dibersihkan, tetapi sebagian login Auth belum terhapus. Jalankan ulang untuk melanjutkan finalisasi.',
              deleted_files: deletedFiles,
              deleted_auth_users_before_error: deletedAuthUsers,
              cleanup_log_id: purgeResult.cleanup_log_id,
            }, 500);
          }
          if (!deleteAuthError) deletedAuthUsers += 1;
        }

        const { data: logRow, error: logReadError } = await serviceClient
          .from('admin_audit_logs')
          .select('new_data')
          .eq('id', purgeResult.cleanup_log_id)
          .maybeSingle();
        if (logReadError || !logRow) throw logReadError || new Error('Catatan audit penghapusan tidak ditemukan.');
        const { error: logUpdateError } = await serviceClient
          .from('admin_audit_logs')
          .update({ new_data: { ...(logRow.new_data || {}), auth_cleanup_complete: true, auth_cleanup_completed_at: new Date().toISOString() } })
          .eq('id', purgeResult.cleanup_log_id);
        if (logUpdateError) throw logUpdateError;

        return json({
          success: true,
          deleted_accounts: purgeResult.deleted_accounts,
          deleted_dependent_rows: purgeResult.deleted_dependent_rows,
          deleted_auth_users: deletedAuthUsers,
          deleted_files: deletedFiles,
          preserved_admin_accounts: true,
          preserved_admin_audit_logs: true,
          preserved_global_settings: true,
          message: 'Seluruh akun percobaan Member dan Talent beserta data terkait telah diproses. Akun Admin/Super Admin dan konfigurasi aplikasi dipertahankan.',
        });
      } catch (_error) {
        return json({ error: 'Pembersihan massal gagal pada tahap persiapan. Periksa audit proses sebelum mencoba kembali.' }, 500);
      }
    }

    if (body?.action === 'bulk_preflight') {
      try {
        const { data: targets, error: targetsError } = await serviceClient
          .from('users')
          .select('id,role')
          .in('role', ['customer', 'talent']);
        if (targetsError) throw targetsError;
        const { data: cleanupPlan, error: cleanupPlanError } = await serviceClient.rpc('get_bulk_customer_talent_cleanup_plan');
        if (cleanupPlanError || !cleanupPlan) throw cleanupPlanError || new Error('Rencana file pembersihan tidak tersedia.');
        const targetIds = (targets || []).map((row: any) => row.id);
        const customerIds = (targets || []).filter((row: any) => row.role === 'customer').map((row: any) => row.id);
        const talentIds = (targets || []).filter((row: any) => row.role === 'talent').map((row: any) => row.id);
        const [talentProfilesResult, bookingsResult, identities, reports, referrals, qrisSubmissions, merchantBusinesses, admins] = await Promise.all([
          talentIds.length ? serviceClient.from('talent_profiles').select('id').in('id', talentIds) : Promise.resolve({ data: [], error: null }),
          (customerIds.length || talentIds.length)
            ? serviceClient.from('bookings').select('id,customer_id,talent_id,status').or([
                customerIds.length ? `customer_id.in.(${customerIds.join(',')})` : '',
                talentIds.length ? `talent_id.in.(${talentIds.join(',')})` : '',
              ].filter(Boolean).join(','))
            : Promise.resolve({ data: [], error: null }),
          targetIds.length ? countRows(serviceClient.from('user_identities').select('id', { count: 'exact', head: true }).in('id', targetIds)) : Promise.resolve(0),
          targetIds.length ? countRows(serviceClient.from('reports_complaints').select('id', { count: 'exact', head: true }).or(`reporter_id.in.(${targetIds.join(',')}),reported_user_id.in.(${targetIds.join(',')})`)) : Promise.resolve(0),
          (targetIds.length || talentIds.length) ? countRows(serviceClient.from('referral_relationships').select('id', { count: 'exact', head: true }).or([
            targetIds.length ? `referrer_id.in.(${targetIds.join(',')})` : '',
            talentIds.length ? `referee_talent_id.in.(${talentIds.join(',')})` : '',
          ].filter(Boolean).join(','))) : Promise.resolve(0),
          customerIds.length ? countRows(serviceClient.from('qris_payment_submissions').select('id', { count: 'exact', head: true }).in('customer_id', customerIds)) : Promise.resolve(0),
          targetIds.length ? countRows(serviceClient.from('merchant_businesses').select('id', { count: 'exact', head: true }).in('owner_user_id', targetIds)) : Promise.resolve(0),
          countRows(serviceClient.from('users').select('id', { count: 'exact', head: true }).eq('role', 'admin')),
        ]);
        if (talentProfilesResult.error || bookingsResult.error) throw talentProfilesResult.error || bookingsResult.error;
        const talentProfileIds = (talentProfilesResult.data || []).map((row: any) => row.id);
        const bookingIds = (bookingsResult.data || []).map((row: any) => row.id);
        const [paymentRows, refunds, payoutRows, payoutAllocations, customerProfiles, talentMedia, earningRows, qrisRows] = await Promise.all([
          bookingIds.length ? serviceClient.from('payments').select('id,payment_status').in('booking_id', bookingIds) : Promise.resolve({ data: [], error: null }),
          bookingIds.length || customerIds.length ? countRows(serviceClient.from('refunds').select('id', { count: 'exact', head: true }).or([
            bookingIds.length ? `booking_id.in.(${bookingIds.join(',')})` : '',
            customerIds.length ? `customer_id.in.(${customerIds.join(',')})` : '',
          ].filter(Boolean).join(','))) : Promise.resolve(0),
          talentProfileIds.length ? serviceClient.from('payout_requests').select('id,amount,payout_status') .in('talent_id', talentProfileIds) : Promise.resolve({ data: [], error: null }),
          talentProfileIds.length ? countRows(serviceClient.from('talent_earnings').select('id', { count: 'exact', head: true }).in('talent_id', talentProfileIds)) : Promise.resolve(0),
          customerIds.length ? countRows(serviceClient.from('customer_profiles').select('id', { count: 'exact', head: true }).in('id', customerIds)) : Promise.resolve(0),
          talentProfileIds.length ? countRows(serviceClient.from('talent_media').select('id', { count: 'exact', head: true }).in('talent_id', talentProfileIds)) : Promise.resolve(0),
          talentProfileIds.length ? serviceClient.from('talent_earnings').select('id,status,net_earning,allocated_payout_amount,paid_out_amount').in('talent_id', talentProfileIds) : Promise.resolve({ data: [], error: null }),
          customerIds.length || bookingIds.length ? serviceClient.from('qris_payment_submissions').select('id,status').or([
            customerIds.length ? `customer_id.in.(${customerIds.join(',')})` : '',
            bookingIds.length ? `booking_id.in.(${bookingIds.join(',')})` : '',
          ].filter(Boolean).join(',')) : Promise.resolve({ data: [], error: null }),
        ]);
        const financialQueryError = paymentRows.error || payoutRows.error || earningRows.error || qrisRows.error;
        if (financialQueryError) throw financialQueryError;
        const payments = (paymentRows.data || []).length;
        const payouts = (payoutRows.data || []).length;
        const completedBookings = (bookingsResult.data || []).filter((row: any) => row.status === 'completed').length;
        const releasedPayments = (paymentRows.data || []).filter((row: any) => row.payment_status === 'released_to_talent').length;
        const approvedQris = (qrisRows.data || []).filter((row: any) => row.status === 'approved').length;
        const availableEarnings = (earningRows.data || []).filter((row: any) => row.status === 'available_for_payout').length;
        const partiallyPaidEarnings = (earningRows.data || []).filter((row: any) => row.status === 'partially_paid_out').length;
        const fullyPaidEarnings = (earningRows.data || []).filter((row: any) => row.status === 'fully_paid_out').length;
        const openPayouts = (payoutRows.data || []).filter((row: any) => ['requested', 'processing'].includes(String(row.payout_status || '').toLowerCase())).length;
        const completedPayouts = (payoutRows.data || []).filter((row: any) => row.payout_status === 'completed_provider_confirmed').length;
        const financialBlockers = bookingIds.length > 0 || payments > 0 || refunds > 0 || payouts > 0 || referrals > 0 || (qrisRows.data || []).length > 0 || (earningRows.data || []).length > 0 || payoutAllocations > 0 || merchantBusinesses > 0 || reports > 0;
        return json({
          success: true,
          summary: {
            customers: customerIds.length,
            talents: talentIds.length,
            admins,
            bookings: bookingIds.length,
            completedBookings,
            payments,
            releasedPayments,
            payouts,
            openPayouts,
            completedPayouts,
            refunds,
            identities,
            reports,
            referrals,
            qrisSubmissions: (qrisRows.data || []).length,
            approvedQris,
            merchantBusinesses,
            customerProfiles,
            talentMedia,
            payoutAllocations,
            availableEarnings,
            partiallyPaidEarnings,
            fullyPaidEarnings,
            financialBlockers,
            storageFiles: Number(cleanupPlan.storage_object_count || 0),
            targetIds,
            pendingAuthCount: Array.isArray(cleanupPlan.pending_auth_user_ids) ? cleanupPlan.pending_auth_user_ids.length : 0,
          },
          requiresTypedConfirmation: true,
          note: 'Audit ini hanya membaca data. Penghapusan massal hanya berjalan setelah Super Admin mengonfirmasi bahwa data target adalah data percobaan dan mengetik frasa konfirmasi yang tepat.',
        });
      } catch (_error) {
        return json({ error: 'Audit massal tidak lengkap. Tidak ada data yang diubah.' }, 500);
      }
    }

    if (body?.action === 'preflight') {
      const targetUserId = typeof body.userId === 'string' ? body.userId : '';
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(targetUserId)) return json({ error: 'ID akun tidak valid.' }, 400);
      const { data: target, error: targetError } = await serviceClient
        .from('users')
        .select('id,role,account_status')
        .eq('id', targetUserId)
        .maybeSingle();
      if (targetError) return json({ error: 'Data akun target gagal diverifikasi.' }, 500);
      if (!target || !['customer', 'talent'].includes(target.role)) return json({ error: 'Akun Customer/Talent tidak ditemukan.' }, 404);

      try {
        const isTalent = target.role === 'talent';
        const activeBookingStatuses = ['pending_payment', 'paid_held_in_escrow', 'confirmed_by_talent', 'in_progress', 'disputed_hold'];
        const pendingPaymentStatuses = ['pending', 'settled_held', 'disputed_hold'];
        const pendingPayoutStatuses = ['requested', 'processing'];
        const pendingRefundStatuses = ['requested', 'approved'];
        const activeReportStatuses = ['open', 'investigating'];
        const activeEarningStatuses = ['held_in_escrow', 'disputed_hold', 'available_for_payout', 'partially_paid_out'];

        const [
          totalBookings, activeBookings, pendingPayments, pendingPayouts, pendingRefunds,
          activeReports, referralLinks, pendingRewards, affiliateEarnings, identityRows,
          qrisSubmissions, orders, cancellationCases, auditRecords, talentEarnings, outstandingTalentEarnings, reservedAllocations,
          totalPayments, totalPayoutRequests, totalRefunds, totalReports, totalReferralRewards, totalAffiliateEarnings, totalPayoutAllocations,
        ] = await Promise.all([
          countRows(serviceClient.from('bookings').select('id', { count: 'exact', head: true }).or(`customer_id.eq.${targetUserId},talent_id.eq.${targetUserId}`)),
          countRows(serviceClient.from('bookings').select('id', { count: 'exact', head: true }).or(`customer_id.eq.${targetUserId},talent_id.eq.${targetUserId}`).in('status', activeBookingStatuses)),
          countRows(serviceClient.from('payments').select('id,bookings!inner(customer_id,talent_id)', { count: 'exact', head: true }).eq(isTalent ? 'bookings.talent_id' : 'bookings.customer_id', targetUserId).in('payment_status', pendingPaymentStatuses)),
          isTalent ? countRows(serviceClient.from('payout_requests').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId).in('payout_status', pendingPayoutStatuses)) : Promise.resolve(0),
          countRows(serviceClient.from('refunds').select('id,bookings!inner(customer_id,talent_id)', { count: 'exact', head: true }).eq(isTalent ? 'bookings.talent_id' : 'customer_id', targetUserId).in('status', pendingRefundStatuses)),
          countRows(serviceClient.from('reports_complaints').select('id', { count: 'exact', head: true }).or(`reporter_id.eq.${targetUserId},reported_user_id.eq.${targetUserId}`).in('status', activeReportStatuses)),
          isTalent ? countRows(serviceClient.from('referral_relationships').select('id', { count: 'exact', head: true }).or(`referrer_id.eq.${targetUserId},referee_talent_id.eq.${targetUserId}`)) : countRows(serviceClient.from('referral_relationships').select('id', { count: 'exact', head: true }).eq('referrer_id', targetUserId)),
          countRows(serviceClient.from('referral_rewards').select('id', { count: 'exact', head: true }).eq('referrer_id', targetUserId).eq('status', 'pending_completion')),
          isTalent ? countRows(serviceClient.from('talent_affiliate_earnings').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId).in('status', activeEarningStatuses)) : Promise.resolve(0),
          countRows(serviceClient.from('user_identities').select('id', { count: 'exact', head: true }).eq('id', targetUserId)),
          isTalent ? Promise.resolve(0) : countRows(serviceClient.from('qris_payment_submissions').select('id', { count: 'exact', head: true }).eq('customer_id', targetUserId)),
          countRows(serviceClient.from('orders').select('id', { count: 'exact', head: true }).eq('user_id', targetUserId)),
          isTalent ? countRows(serviceClient.from('customer_cancellation_cases').select('id,bookings!inner(talent_id)', { count: 'exact', head: true }).eq('bookings.talent_id', targetUserId)) : countRows(serviceClient.from('customer_cancellation_cases').select('id', { count: 'exact', head: true }).eq('customer_id', targetUserId)),
          countRows(serviceClient.from('admin_audit_logs').select('id', { count: 'exact', head: true }).eq('target_id', targetUserId)),
          isTalent ? countRows(serviceClient.from('talent_earnings').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId)) : Promise.resolve(0),
          isTalent ? countRows(serviceClient.from('talent_earnings').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId).in('status', activeEarningStatuses)) : Promise.resolve(0),
          isTalent ? countRows(serviceClient.from('payout_earnings_allocations').select('id,talent_earnings!inner(talent_id)', { count: 'exact', head: true }).eq('talent_earnings.talent_id', targetUserId).eq('status', 'reserved')) : Promise.resolve(0),
          countRows(serviceClient.from('payments').select('id,bookings!inner(customer_id,talent_id)', { count: 'exact', head: true }).eq(isTalent ? 'bookings.talent_id' : 'bookings.customer_id', targetUserId)),
          isTalent ? countRows(serviceClient.from('payout_requests').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId)) : Promise.resolve(0),
          isTalent ? countRows(serviceClient.from('refunds').select('id,bookings!inner(talent_id)', { count: 'exact', head: true }).eq('bookings.talent_id', targetUserId)) : countRows(serviceClient.from('refunds').select('id', { count: 'exact', head: true }).eq('customer_id', targetUserId)),
          countRows(serviceClient.from('reports_complaints').select('id', { count: 'exact', head: true }).or(`reporter_id.eq.${targetUserId},reported_user_id.eq.${targetUserId}`)),
          countRows(serviceClient.from('referral_rewards').select('id', { count: 'exact', head: true }).eq('referrer_id', targetUserId)),
          isTalent ? countRows(serviceClient.from('talent_affiliate_earnings').select('id', { count: 'exact', head: true }).eq('talent_id', targetUserId)) : Promise.resolve(0),
          isTalent ? countRows(serviceClient.from('payout_earnings_allocations').select('id,talent_earnings!inner(talent_id)', { count: 'exact', head: true }).eq('talent_earnings.talent_id', targetUserId)) : Promise.resolve(0),
        ]);

        const checks = [
          { key: 'active_bookings', label: 'Booking belum selesai', count: activeBookings, blocker: activeBookings > 0 },
          { key: 'pending_payments', label: 'Pembayaran tertahan / belum selesai', count: pendingPayments, blocker: pendingPayments > 0 },
          { key: 'pending_payouts', label: 'Payout menunggu / diproses', count: pendingPayouts, blocker: pendingPayouts > 0 },
          { key: 'pending_refunds', label: 'Refund menunggu / disetujui', count: pendingRefunds, blocker: pendingRefunds > 0 },
          { key: 'active_reports', label: 'Laporan atau sengketa terbuka', count: activeReports, blocker: activeReports > 0 },
          { key: 'pending_rewards', label: 'Reward referral belum dikreditkan', count: pendingRewards, blocker: pendingRewards > 0 },
          { key: 'talent_earnings', label: 'Saldo dan earning Talent yang belum selesai', count: outstandingTalentEarnings, blocker: outstandingTalentEarnings > 0 },
          { key: 'reserved_allocations', label: 'Saldo yang sedang dialokasikan untuk payout', count: reservedAllocations, blocker: reservedAllocations > 0 },
          { key: 'affiliate_earnings', label: 'Saldo affiliate / earning aktif', count: affiliateEarnings, blocker: affiliateEarnings > 0 },
          { key: 'talent_earnings_history', label: 'Riwayat ledger penghasilan Talent', count: talentEarnings, blocker: false, manualReview: talentEarnings > 0 },
          { key: 'identity_records', label: 'Catatan identitas / KTP', count: identityRows, blocker: false, manualReview: identityRows > 0 },
          { key: 'qris_submissions', label: 'Bukti pembayaran QRIS', count: qrisSubmissions, blocker: false, manualReview: qrisSubmissions > 0 },
          { key: 'orders', label: 'Riwayat pesanan', count: orders, blocker: false, manualReview: orders > 0 },
          { key: 'referral_links', label: 'Relasi referral', count: referralLinks, blocker: false, manualReview: referralLinks > 0 },
          { key: 'total_bookings', label: 'Total riwayat booking', count: totalBookings, blocker: false, manualReview: totalBookings > 0 },
          { key: 'cancellation_cases', label: 'Riwayat kasus pembatalan', count: cancellationCases, blocker: false, manualReview: cancellationCases > 0 },
          { key: 'audit_records', label: 'Catatan audit terkait akun', count: auditRecords, blocker: false, manualReview: auditRecords > 0 },
          { key: 'payment_history', label: 'Seluruh riwayat pembayaran', count: totalPayments, blocker: false, manualReview: totalPayments > 0 },
          { key: 'payout_history', label: 'Seluruh riwayat payout', count: totalPayoutRequests, blocker: false, manualReview: totalPayoutRequests > 0 },
          { key: 'refund_history', label: 'Seluruh riwayat refund', count: totalRefunds, blocker: false, manualReview: totalRefunds > 0 },
          { key: 'report_history', label: 'Seluruh riwayat laporan', count: totalReports, blocker: false, manualReview: totalReports > 0 },
          { key: 'referral_reward_history', label: 'Seluruh riwayat reward referral', count: totalReferralRewards, blocker: false, manualReview: totalReferralRewards > 0 },
          { key: 'affiliate_earning_history', label: 'Seluruh riwayat earning affiliate', count: totalAffiliateEarnings, blocker: false, manualReview: totalAffiliateEarnings > 0 },
          { key: 'payout_allocation_history', label: 'Seluruh riwayat alokasi payout', count: totalPayoutAllocations, blocker: false, manualReview: totalPayoutAllocations > 0 },
        ];
        const blockers = checks.filter((item) => item.blocker).length;
        const manualReviews = checks.filter((item) => item.manualReview).length;
        return json({
          success: true,
          preflight: {
            status: blockers > 0 ? 'blocked' : 'manual_review_required',
            blockers,
            manualReviews,
            checks,
            permanentDeletionEnabled: false,
            note: 'Pemeriksaan ini hanya membaca data. Hasil tanpa blocker bukan persetujuan penghapusan; retensi data, file Storage, audit, dan kewajiban hukum tetap perlu ditinjau manual.',
          },
        });
      } catch (_error) {
        return json({ error: 'Pemeriksaan kelayakan tidak lengkap. Demi keamanan, akun tidak boleh diproses untuk penghapusan.' }, 500);
      }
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
