import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const projectUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const version = process.env.YUKU_OTA_VERSION?.trim();
const appId = process.env.YUKU_OTA_APP_ID?.trim() || "yuku.app";
if (!projectUrl || !serviceKey || !version) {
  throw new Error("Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and YUKU_OTA_VERSION before publishing.");
}
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error("YUKU_OTA_VERSION must use semantic versioning, e.g. 2.0.1.");
}

if (!["yuku.app", "yuku.app.preview"].includes(appId)) throw new Error("Unsupported YUKU_OTA_APP_ID.");
const zipName = `yuku-ota-${appId.replaceAll(".", "-")}-${version}.zip`;
const zipPath = resolve(zipName);
const cli = spawn("npx", [
  "--yes", "@capgo/cli@latest", "bundle", "zip", appId,
  "--path", "./dist", "--bundle", version, "--name", zipName, "--json",
], { stdio: ["ignore", "pipe", "inherit"] });

let stdout = "";
cli.stdout.setEncoding("utf8");
cli.stdout.on("data", (chunk) => { stdout += chunk; });
const exitCode = await new Promise((resolveExit, reject) => {
  cli.once("error", reject);
  cli.once("close", resolveExit);
});
if (exitCode !== 0) throw new Error(`Capgo CLI bundle zip failed with exit code ${exitCode}.`);

let checksum = "";
const jsonMatch = stdout.match(/\{[\s\S]*\}/);
if (jsonMatch) {
  try {
    const metadata = JSON.parse(jsonMatch[0]);
    checksum = String(metadata.checksum ?? "");
  } catch {
    // The archive is still independently hashed below.
  }
}
const archive = await readFile(zipPath);
await stat(zipPath);
const archiveSha256 = createHash("sha256").update(archive).digest("hex");
if (checksum && !/^[a-fA-F0-9]{64}$/.test(checksum)) {
  throw new Error("Capgo CLI returned an invalid SHA-256 checksum.");
}
const finalChecksum = checksum || archiveSha256;
const bundlePath = `releases/${appId}/${version}/${zipName}`;
const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
};

const upload = await fetch(`${projectUrl}/storage/v1/object/yuku-ota/${bundlePath}`, {
  method: "POST",
  headers: {
    ...headers,
    "Content-Type": "application/zip",
    "x-upsert": "false",
    "cache-control": "31536000",
  },
  body: archive,
});
if (!upload.ok) {
  throw new Error(`OTA archive upload failed (${upload.status}): ${await upload.text()}`);
}

const release = await fetch(`${projectUrl}/rest/v1/yuku_ota_releases`, {
  method: "POST",
  headers: {
    ...headers,
    "Content-Type": "application/json",
    Prefer: "return=minimal",
  },
  body: JSON.stringify({
    app_id: appId,
    platform: "shared",
    version,
    bundle_path: bundlePath,
    checksum: finalChecksum,
    active: true,
  }),
});
if (!release.ok) {
  throw new Error(`OTA release registration failed (${release.status}): ${await release.text()}`);
}

const retire = await fetch(
  `${projectUrl}/rest/v1/yuku_ota_releases?app_id=eq.${encodeURIComponent(appId)}&platform=eq.shared&active=eq.true&version=neq.${encodeURIComponent(version)}`,
  {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ active: false }),
  },
);
if (!retire.ok) {
  throw new Error(`OTA release was registered, but previous shared releases could not be retired (${retire.status}): ${await retire.text()}`);
}


const releasesResponse = await fetch(
  `${projectUrl}/rest/v1/yuku_ota_releases?app_id=eq.${encodeURIComponent(appId)}&platform=eq.shared&select=bundle_path,created_at,active&order=created_at.desc&limit=5000`,
  { headers },
);
if (!releasesResponse.ok) {
  console.warn(`OTA retention skipped: could not list release history (${releasesResponse.status}).`);
} else {
  const releaseRows = await releasesResponse.json();
  const seenPaths = new Set();
  const orderedPaths = [];
  for (const row of releaseRows) {
    const path = row.bundle_path;
    if (
      typeof path === "string" &&
      path.startsWith(`releases/${appId}/`) &&
      path.endsWith(".zip") &&
      !seenPaths.has(path)
    ) {
      seenPaths.add(path);
      orderedPaths.push({ path, active: row.active === true });
    }
  }

  const keepPaths = new Set(
    orderedPaths.filter((row) => row.active).map((row) => row.path),
  );
  for (const row of orderedPaths) {
    if (keepPaths.size >= 5) break;
    keepPaths.add(row.path);
  }
  const prunePaths = orderedPaths
    .filter((row) => !row.active && !keepPaths.has(row.path))
    .map((row) => row.path);

  for (let index = 0; index < prunePaths.length; index += 100) {
    const batch = prunePaths.slice(index, index + 100);
    const removal = await fetch(`${projectUrl}/storage/v1/object/yuku-ota/remove`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: batch }),
    });
    if (!removal.ok) {
      console.warn(
        `OTA retention stopped after ${index} removals (${removal.status}): ${await removal.text()}`,
      );
      break;
    }
  }
  console.log(`OTA retention: kept ${keepPaths.size} release bundles; evaluated ${prunePaths.length} old bundles.`);
}

console.log(`YUKU OTA ${appId} ${version} published. SHA-256: ${finalChecksum}`);
