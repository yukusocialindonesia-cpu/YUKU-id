import { createClient } from "@supabase/supabase-js";
import { writeFile } from "node:fs/promises";

const projectUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const confirmation = process.env.YUKU_OTA_CONFIRM ?? "";
const bucket = "yuku-ota";
const appIds = ["yuku.app", "yuku.app.preview"];
const pageSize = 1000;
const keepPerApp = 5;

if (!projectUrl || !serviceKey) throw new Error("Missing Supabase URL or service role key.");
if (confirmation !== "DELETE_OLD_OTA_OBJECTS") throw new Error("Deletion blocked: missing exact confirmation.");

const supabase = createClient(projectUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function loadReleases() {
  const rows = [];
  for (const appId of appIds) {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("yuku_ota_releases")
        .select("app_id,platform,version,bundle_path,active,created_at")
        .eq("app_id", appId)
        .eq("platform", "shared")
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(`Unable to read ${appId} OTA registry: ${error.message}`);
      rows.push(...(data ?? []));
      if (!data || data.length < pageSize) break;
      if (offset >= 100000) throw new Error("Registry pagination safety limit reached.");
    }
  }
  if (rows.length === 0) throw new Error("Shared OTA registry is empty; refusing deletion.");
  return rows;
}

async function listFiles(path = "releases", depth = 0) {
  if (depth > 5) throw new Error("Unexpectedly deep OTA Storage folder; refusing cleanup.");
  const files = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.storage.from(bucket).list(path, {
      limit: pageSize, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Unable to list Storage folder ${path}: ${error.message}`);
    for (const item of data ?? []) {
      const fullPath = path ? `${path}/${item.name}` : item.name;
      if (item.id === null) files.push(...await listFiles(fullPath, depth + 1));
      else files.push({ name: fullPath, created_at: item.created_at ?? null, metadata: item.metadata ?? null });
    }
    if (!data || data.length < pageSize) break;
  }
  return files;
}

const [releaseRows, objects] = await Promise.all([loadReleases(), listFiles()]);
const objectByPath = new Map(objects.map((item) => [item.name, item]));
const candidates = [];
const protectedPaths = new Set();
const appSummaries = [];

for (const appId of appIds) {
  const byPath = new Map();
  for (const row of releaseRows) {
    if (row.app_id !== appId) continue;
    const path = row.bundle_path;
    const segments = typeof path === "string" ? path.split("/") : [];
    const safePath =
      !path.includes("\\") &&
      !segments.includes("..") &&
      (
        (segments.length === 3 && segments[0] === "releases" && segments[2].endsWith(".zip")) ||
        (segments.length === 4 && segments[0] === "releases" && segments[1] === appId && segments[3].endsWith(".zip"))
      );
    if (!safePath) {
      throw new Error(`Unexpected ${appId} registry path; refusing cleanup: ${String(path)}`);
    }
    const previous = byPath.get(path);
    if (!previous || Date.parse(row.created_at) > Date.parse(previous.created_at)) {
      byPath.set(path, row);
    }
  }

  const ordered = [...byPath.values()].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  if (ordered.length === 0) throw new Error(`No shared releases found for ${appId}; refusing cleanup.`);

  const keep = new Set(ordered.slice(0, keepPerApp).map((row) => row.bundle_path));
  for (const row of ordered) {
    if (row.active === true || keep.has(row.bundle_path)) protectedPaths.add(row.bundle_path);
  }

  let appCandidates = 0;
  for (const row of ordered) {
    if (row.active === true || keep.has(row.bundle_path)) continue;
    const object = objectByPath.get(row.bundle_path);
    if (!object) continue;
    candidates.push({
      name: row.bundle_path,
      app_id: appId,
      version: row.version,
      created_at: row.created_at,
      size: object.metadata?.size ?? null,
    });
    appCandidates += 1;
  }
  appSummaries.push({
    app_id: appId,
    registered_shared_paths: ordered.length,
    protected_latest_paths: keep.size,
    active_paths_protected: ordered.filter((row) => row.active === true).length,
    existing_old_inactive_objects_to_remove: appCandidates,
  });
}

if (candidates.length === 0) throw new Error("No old inactive registered OTA objects matched retention policy; nothing deleted.");
if (candidates.length > 500) throw new Error(`Safety limit exceeded: ${candidates.length} candidates; refusing cleanup.`);

const totalBytes = candidates.reduce((sum, item) => sum + Number(item.size ?? 0), 0);
const plan = {
  generated_at: new Date().toISOString(),
  bucket,
  policy: `Protect every active release and the ${keepPerApp} newest distinct shared bundles per app; remove only older inactive registered objects that still exist in Storage.`,
  storage_objects_scanned: objects.length,
  registry_rows_scanned: releaseRows.length,
  protected_path_count: protectedPaths.size,
  candidate_count: candidates.length,
  candidate_mb: Number((totalBytes / 1024 / 1024).toFixed(2)),
  app_summaries: appSummaries,
  candidates,
};
await writeFile("ota-cleanup-plan.json", JSON.stringify(plan, null, 2));
console.log(JSON.stringify(plan, null, 2));

let removed = 0;
for (let offset = 0; offset < candidates.length; offset += 100) {
  const batch = candidates.slice(offset, offset + 100).map((item) => item.name);
  if (batch.some((path) => protectedPaths.has(path))) {
    throw new Error("Candidate overlaps a protected OTA path; stopping before removal.");
  }
  const { data, error } = await supabase.storage.from(bucket).remove(batch);
  if (error) throw new Error(`Storage removal failed after ${removed} objects: ${error.message}`);
  if (!data || data.length !== batch.length) {
    throw new Error(`Storage API confirmed ${data?.length ?? 0} removals for ${batch.length} requested; stop and inspect.`);
  }
  removed += data.length;
  console.log(`Removed ${removed}/${candidates.length} verified old inactive OTA objects.`);
}
console.log(`Cleanup complete: removed ${removed} objects (${(totalBytes / 1024 / 1024).toFixed(2)} MB estimated). All active releases and the latest ${keepPerApp} distinct bundles per app were protected.`);
