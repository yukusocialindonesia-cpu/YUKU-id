import { createClient } from "@supabase/supabase-js";
import { writeFile } from "node:fs/promises";

const projectUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dryRun = process.env.YUKU_OTA_DRY_RUN !== "false";
const confirmation = process.env.YUKU_OTA_CONFIRM ?? "";
const keepInactive = Number.parseInt(process.env.YUKU_OTA_KEEP_INACTIVE ?? "5", 10);
const appId = "yuku.app";
const bucket = "yuku-ota";
const pageSize = 1000;

if (!projectUrl || !serviceKey) {
  throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY GitHub Actions secret.");
}
if (!Number.isInteger(keepInactive) || keepInactive < 5 || keepInactive > 20) {
  throw new Error("YUKU_OTA_KEEP_INACTIVE must be between 5 and 20.");
}
if (!dryRun && confirmation !== "DELETE_OLD_OTA_OBJECTS") {
  throw new Error("Deletion blocked. Set confirmation to DELETE_OLD_OTA_OBJECTS after reviewing a dry run.");
}

const supabase = createClient(projectUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function loadReleases() {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("yuku_ota_releases")
      .select("id,app_id,platform,version,bundle_path,active,created_at")
      .eq("app_id", appId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`Unable to read OTA release registry: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
    if (offset >= 100000) throw new Error("Release registry exceeded the safety pagination limit.");
  }
  return rows;
}

// List actual Storage objects, not just historical release rows. The registry
// intentionally retains metadata for many releases whose ZIPs were already
// removed; attempting to remove those stale paths makes Storage cleanup fail.
async function loadStoredObjectPaths() {
  const paths = [];
  const pendingFolders = [`releases/${appId}`];

  while (pendingFolders.length) {
    const folder = pendingFolders.pop();
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.storage.from(bucket).list(folder, {
        limit: pageSize,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new Error(`Unable to list OTA Storage folder ${folder}: ${error.message}`);
      for (const entry of data ?? []) {
        const path = `${folder}/${entry.name}`;
        if (entry.id === null) pendingFolders.push(path);
        else paths.push(path);
      }
      if (!data || data.length < pageSize) break;
      if (offset >= 100000) throw new Error(`Storage folder exceeded the safety pagination limit: ${folder}`);
    }
  }
  return [...new Set(paths)].sort();
}

function buildPlan(rows, storedObjectPaths) {
  if (rows.length === 0) throw new Error("OTA release registry is empty; refusing to guess Storage paths.");
  for (const row of rows) {
    if (!row.bundle_path || !row.bundle_path.startsWith("releases/") ||
        row.bundle_path.startsWith("/") || row.bundle_path.split("/").includes("..")) {
      throw new Error(`Unsafe or unexpected bundle_path in release ${row.id}; refusing cleanup.`);
    }
  }

  const activeShared = rows.filter((row) => row.platform === "shared" && row.active);
  if (activeShared.length !== 1) {
    throw new Error(`Expected exactly one active shared OTA release, found ${activeShared.length}; refusing cleanup.`);
  }

  const newestInactiveShared = rows
    .filter((row) => row.platform === "shared" && !row.active)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, keepInactive);

  const protectedPaths = new Set(
    rows.filter((row) => row.active).map((row) => row.bundle_path),
  );
  for (const row of newestInactiveShared) protectedPaths.add(row.bundle_path);

  const allRegistryPaths = new Set(rows.map((row) => row.bundle_path));
  const missingActivePaths = [...protectedPaths].filter((path) => !storedObjectPaths.includes(path));
  if (missingActivePaths.length) {
    throw new Error(`Protected active/retained OTA object is missing: ${missingActivePaths.join(", ")}; refusing cleanup.`);
  }
  // Only delete objects that both exist in Storage and are referenced by the
  // release registry. Unknown/unreferenced objects are preserved for review.
  const deletePaths = storedObjectPaths.filter((path) =>
    allRegistryPaths.has(path) && !protectedPaths.has(path)
  );

  return {
    generatedAt: new Date().toISOString(),
    project: new URL(projectUrl).hostname,
    bucket,
    appId,
    dryRun,
    registryRows: rows.length,
    distinctRegistryPaths: allRegistryPaths.size,
    existingStorageObjects: storedObjectPaths.length,
    activeSharedRelease: activeShared[0].version,
    retainedInactiveShared: newestInactiveShared.map((row) => ({
      version: row.version,
      created_at: row.created_at,
      bundle_path: row.bundle_path,
    })),
    protectedPathCount: protectedPaths.size,
    missingRegistryObjects: [...allRegistryPaths].filter((path) => !storedObjectPaths.includes(path)).length,
    unreferencedStorageObjects: storedObjectPaths.filter((path) => !allRegistryPaths.has(path)).length,
    deleteCount: deletePaths.length,
    deletePaths,
  };
}

const initialRows = await loadReleases();
const initialStoragePaths = await loadStoredObjectPaths();
const plan = buildPlan(initialRows, initialStoragePaths);
await writeFile("ota-cleanup-plan.json", JSON.stringify(plan, null, 2));
console.log(JSON.stringify({
  mode: dryRun ? "DRY RUN — NO OBJECTS DELETED" : "DELETE",
  registryRows: plan.registryRows,
  distinctRegistryPaths: plan.distinctRegistryPaths,
  existingStorageObjects: plan.existingStorageObjects,
  missingRegistryObjects: plan.missingRegistryObjects,
  unreferencedStorageObjects: plan.unreferencedStorageObjects,
  activeSharedRelease: plan.activeSharedRelease,
  retainedInactiveShared: plan.retainedInactiveShared.map((item) => item.version),
  protectedPathCount: plan.protectedPathCount,
  candidateDeleteCount: plan.deleteCount,
  sampleDeletePaths: plan.deletePaths.slice(0, 10),
}, null, 2));

if (dryRun) {
  console.log("Dry run complete. Download ota-cleanup-plan artifact and review the exact paths before a deletion run.");
  process.exit(0);
}
if (plan.deleteCount === 0) {
  console.log("No old OTA objects need deletion.");
  process.exit(0);
}

// Re-read immediately before destructive work to avoid acting on a stale release registry.
const freshRows = await loadReleases();
const freshStoragePaths = await loadStoredObjectPaths();
const freshPlan = buildPlan(freshRows, freshStoragePaths);
if (JSON.stringify([...plan.deletePaths].sort()) !== JSON.stringify([...freshPlan.deletePaths].sort())) {
  throw new Error("OTA release registry changed after planning; refusing deletion. Run a fresh dry run.");
}

let deleted = 0;
for (let offset = 0; offset < plan.deletePaths.length; offset += 1000) {
  const batch = plan.deletePaths.slice(offset, offset + 1000);
  const { data, error } = await supabase.storage.from(bucket).remove(batch);
  if (error) throw new Error(`Storage deletion failed after ${deleted} objects: ${error.message}`);
  if (!data || data.length !== batch.length) {
    throw new Error(`Storage API returned ${data?.length ?? 0} removals for a batch of ${batch.length}; stop and inspect Storage.`);
  }
  deleted += data.length;
  console.log(`Deleted ${deleted}/${plan.deleteCount} old OTA objects.`);
}

console.log(`Cleanup complete: ${deleted} old OTA objects removed. Registry rows and release metadata were not modified.`);
