import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPPORTED_APP_IDS = new Set(["yuku.app", "yuku.app.preview"]);
const BUCKET = "yuku-ota";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function parseVersion(value: unknown): number[] | null {
  if (typeof value !== "string" || value === "builtin") return null;
  const match = value.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/);
  return match ? match.slice(1, 4).map(Number) : null;
}

function isNewer(latest: string, current: unknown): boolean {
  if (current === "builtin" || typeof current !== "string") return true;
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return latest !== current;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ message: "Method not allowed" }), { status: 405, headers: corsHeaders });
  }

  let appInfo: Record<string, unknown>;
  try {
    appInfo = await request.json();
  } catch {
    return new Response(JSON.stringify({ message: "Invalid JSON" }), { status: 400, headers: corsHeaders });
  }

  const appId = String(appInfo.app_id ?? "");
  if (!SUPPORTED_APP_IDS.has(appId) || !["android", "ios"].includes(String(appInfo.platform))) {
    return new Response(JSON.stringify({ message: "Unsupported app or platform" }), { status: 200, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  let serviceKey = serviceRoleKey;
  if (!serviceKey && secretKeysRaw) {
    try {
      const keys = JSON.parse(secretKeysRaw) as Record<string, string>;
      serviceKey = keys.default;
    } catch {
      // Fall through to a controlled configuration error.
    }
  }
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ message: "OTA server is not configured" }), { status: 500, headers: corsHeaders });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: release, error } = await admin
    .from("yuku_ota_releases")
    .select("version,bundle_path,checksum")
    .eq("app_id", appId)
    .eq("platform", "shared")
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("YUKU OTA release lookup failed", error);
    return new Response(JSON.stringify({ message: "Unable to check updates" }), { status: 500, headers: corsHeaders });
  }
  if (!release || !isNewer(release.version, appInfo.version_name)) {
    return new Response(JSON.stringify({ message: "No update available" }), { status: 200, headers: corsHeaders });
  }

  const bundleUrl = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${release.bundle_path}`;
  return new Response(JSON.stringify({
    version: release.version,
    url: bundleUrl,
    checksum: release.checksum,
  }), { status: 200, headers: corsHeaders });
});
