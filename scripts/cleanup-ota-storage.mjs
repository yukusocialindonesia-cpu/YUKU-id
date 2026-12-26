import { createClient } from "@supabase/supabase-js";
import { writeFile } from "node:fs/promises";

const projectUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const confirmation = process.env.YUKU_OTA_CONFIRM ?? "";
const bucket = "yuku-ota";
const cutoff = Date.parse("2026-12-19T00:00:00Z");
const legacyPath = /^releases\/\d+\.\d+\.\d+\/yuku-ota-\d+\.\d+\.\d+\.zip$/;
const pageSize = 1000;

if (!projectUrl || !serviceKey) throw new Error("Missing Supabase URL or service role key.");
if (confirmation !== "DELETE_OLD_OTA_OBJECTS") throw new Error("Deletion blocked: missing exact confirmation.");

const supabase = createClient(projectUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function loadRegisteredPaths() {
  const paths = new Set();
  for (const appId of ["yuku.app", "yuku.app.preview"]) {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("yuku_ota_releases")
        .select("bundle_path")
        .eq("app_id", appId)
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(`Unable to read ${appId} OTA registry: ${error.message}`);
      for (const row of data ?? []) {
        if (row.bundle_path) paths.add(row.bundle_path);
      }
      if (!data || data.length < pageSize) break;
      if (offset >= 100000) throw new Error("Registry pagination safety limit reached.");
    }
  }
  if (paths.size === 0) throw new Error("Both OTA registries are empty; refusing deletion.");
  return paths;
}

async function listFiles(path = "releases", depth = 0) {
  if (depth > 4) throw new Error("Unexpectedly deep OTA Storage folder; refusing cleanup.");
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

const [registered, objects] = await Promise.all([loadRegisteredPaths(), listFiles()]);
const candidates = objects.filter((item) =>
  legacyPath.test(item.name) &&
  !registered.has(item.name) &&
  item.created_at &&
  Date.parse(item.created_at) < cutoff
);
if (candidates.length === 0) throw new Error("No verified legacy objects matched the strict cleanup rule; nothing deleted.");

const totalBytes = candidates.reduce((sum, item) => sum + Number(item.metadata?.size ?? 0), 0);
const plan = {
  generated_at: new Date().toISOString(),
  bucket,
  rule: "Only unregistered releases/<semver>/yuku-ota-<semver>.zip objects created before 2026-12-19 UTC",
  registry_paths_protected: registered.size,
  storage_objects_scanned: objects.length,
  candidate_count: candidates.length,
  candidate_mb: Number((totalBytes / 1024 / 1024).toFixed(2)),
  candidates: candidates.map(({ name, created_at, metadata }) => ({ name, created_at, size: metadata?.size ?? null })),
};
await writeFile("ota-cleanup-plan.json", JSON.stringify(plan, null, 2));
console.log(JSON.stringify({ ...plan, candidates: plan.candidates.slice(0, 10) }, null, 2));

let removed = 0;
for (let offset = 0; offset < candidates.length; offset += 100) {
  const batch = candidates.slice(offset, offset + 100).map((item) => item.name);
  const { data, error } = await supabase.storage.from(bucket).remove(batch);
  if (error) throw new Error(`Storage removal failed after ${removed} objects: ${error.message}`);
  if (!data || data.length !== batch.length) {
    throw new Error(`Storage API confirmed ${data?.length ?? 0} removals for ${batch.length} requested; stop and inspect.`);
  }
  removed += data.length;
  console.log(`Removed ${removed}/${candidates.length} verified legacy OTA objects.`);
}
console.log(`Cleanup complete: removed ${removed} objects (${(totalBytes / 1024 / 1024).toFixed(2)} MB estimated). All registered production and preview paths were protected.`);
