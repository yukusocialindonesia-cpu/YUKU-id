import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const BUCKET = "professional-service-documents";
const PAGE_SIZE = 500;
const MAX_OBJECTS = 10_000;
const allowedOrigins = new Set([
  "https://yukupriends.my.id",
  "https://www.yukupriends.my.id",
  "https://yuku-friends.yukusocial-indonesia.workers.dev",
  "http://localhost:5173",
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
]);

function json(body: unknown, status: number, origin: string | null): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  });
  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

function getSecretKey(): string | null {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.default === "string" && parsed.default.length > 0) return parsed.default;
    } catch {
      // Fall back to the legacy server-only key.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || null;
}

type StorageEntry = {
  name: string;
  id?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type InventoryObject = {
  path: string;
  size: number | null;
  created_at: string | null;
  updated_at: string | null;
};

async function listAllObjects(admin: ReturnType<typeof createClient>) {
  const objects: InventoryObject[] = [];
  const folders: string[] = [""];
  let truncated = false;

  while (folders.length > 0 && !truncated) {
    const prefix = folders.pop()!;
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await admin.storage.from(BUCKET).list(prefix, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new Error("Storage inventory could not be read.");
      const entries = (data || []) as StorageEntry[];

      for (const entry of entries) {
        const path = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (!entry.id) {
          folders.push(path);
          continue;
        }
        objects.push({
          path,
          size: typeof entry.metadata?.size === "number" ? entry.metadata.size : null,
          created_at: entry.created_at || null,
          updated_at: entry.updated_at || null,
        });
        if (objects.length >= MAX_OBJECTS) {
          truncated = true;
          break;
        }
      }
      if (truncated || entries.length < PAGE_SIZE) break;
    }
  }

  return { objects, truncated };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) {
    return json({ error: "Origin tidak diizinkan." }, 403, null);
  }
  if (req.method === "OPTIONS") return json({ ok: true }, 200, origin);
  if (req.method !== "POST") return json({ error: "Method tidak diizinkan." }, 405, origin);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json({ error: "Sesi login diperlukan." }, 401, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY");
  const secretKey = getSecretKey();
  if (!supabaseUrl || !publishableKey || !secretKey) {
    return json({ error: "Konfigurasi layanan inventaris belum lengkap." }, 500, origin);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const token = authorization.slice("Bearer ".length);
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Sesi login tidak valid." }, 401, origin);

    const { data: account, error: accountError } = await admin
      .from("users")
      .select("account_status")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (accountError || account?.account_status !== "active") {
      return json({ error: "Akun tidak aktif atau tidak memiliki akses." }, 403, origin);
    }

    const { data: access, error: accessError } = await userClient.rpc("get_admin_access");
    if (accessError || access?.is_super_admin !== true) {
      return json({ error: "Hanya Super Admin yang dapat melihat inventaris dokumen." }, 403, origin);
    }

    const [{ data: references, error: referencesError }, inventory] = await Promise.all([
      admin.from("professional_service_applications")
        .select("credential_document_path,supporting_document_path")
        .range(0, MAX_OBJECTS - 1),
      listAllObjects(admin),
    ]);
    if (referencesError || !references) {
      return json({ error: "Referensi dokumen pengajuan tidak dapat dibaca." }, 500, origin);
    }

    const referencedPaths = new Set<string>();
    for (const row of references) {
      if (row.credential_document_path) referencedPaths.add(row.credential_document_path);
      if (row.supporting_document_path) referencedPaths.add(row.supporting_document_path);
    }

    const orphanCandidates = inventory.objects.filter((object) => !referencedPaths.has(object.path));
    return json({
      ok: true,
      bucket: BUCKET,
      read_only: true,
      deletion_performed: false,
      complete: !inventory.truncated && references.length < MAX_OBJECTS,
      scanned_objects: inventory.objects.length,
      scanned_application_rows: references.length,
      orphan_candidate_count: orphanCandidates.length,
      orphan_candidates: orphanCandidates,
      message: inventory.truncated || references.length >= MAX_OBJECTS
        ? "Hasil parsial: batas pemindaian tercapai. Tidak ada file yang dihapus."
        : "Inventaris selesai. Kandidat belum dihapus dan wajib diperiksa ulang sebelum tindakan apa pun.",
    }, 200, origin);
  } catch (error) {
    console.error("Professional document inventory failed", error);
    return json({ error: "Inventaris dokumen gagal diproses. Tidak ada file yang dihapus." }, 500, origin);
  }
});
