const SITE_NAME = "YUKU SOCIAL";
const SITE_URL = "https://yukupriends.my.id";
const FALLBACK_IMAGE = `${SITE_URL}/og-image.png`;
const PROFILE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function safeProfileImage(value, supabaseHost) {
  try {
    const image = new URL(value);
    if (image.protocol !== "https:" || image.hostname !== supabaseHost) return FALLBACK_IMAGE;
    return image.toString();
  } catch {
    return FALLBACK_IMAGE;
  }
}

function replaceProfileMetadata(html, profile, profileUrl, imageUrl) {
  const name = String(profile.display_name || "Talent YUKU").trim().slice(0, 100);
  const title = `Profil ${name} di YUKU SOCIAL`;
  const description = String(
    profile.headline || profile.bio || `Kenali ${name} di YUKU SOCIAL. Real Friends. Real Moments.`
  ).replace(/\s+/g, " ").trim().slice(0, 240);
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(profileUrl)}" />`,
    `<meta property="og:type" content="profile" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="id_ID" />`,
    `<meta property="og:url" content="${escapeHtml(profileUrl)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${escapeHtml(`Foto profil ${name}`)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`,
  ].join("\n    ");

  const withoutOldSocialTags = html
    .replace(/<meta\b[^>]*>/gi, (tag) =>
      /(?:property|name)\s*=\s*["'](?:og:|twitter:)/i.test(tag) ? "" : tag
    )
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, "")
    .replace(/<title>[^<]*<\/title>/i, "");
  return withoutOldSocialTags.replace(/<head([^>]*)>/i, `<head$1>\n    ${tags}`);
}

async function getCurrentBranding(env) {
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return null;
  try {
    const endpoint = new URL(`${supabaseUrl}/rest/v1/site_branding`);
    endpoint.searchParams.set("select", "logo_path,icon_path,updated_at");
    endpoint.searchParams.set("id", "eq.true");
    endpoint.searchParams.set("limit", "1");
    const response = await fetch(endpoint, {
      headers: { apikey: publishableKey, Accept: "application/json" },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return null;
    const rows = await response.json();
    return Array.isArray(rows) ? rows[0] || null : null;
  } catch {
    return null;
  }
}

function brandingAssetUrl(env, path, version) {
  if (!path || !env.SUPABASE_URL) return null;
  const base = String(env.SUPABASE_URL).replace(/\/$/, "");
  const url = new URL(`${base}/storage/v1/object/public/branding/${String(path).split("/").map(encodeURIComponent).join("/")}`);
  if (version) url.searchParams.set("v", String(new Date(version).getTime()));
  return url.toString();
}

async function redirectBrandAsset(request, env, kind) {
  const branding = await getCurrentBranding(env);
  if (!branding) return null;
  const path = kind === "logo" ? branding.logo_path : branding.icon_path;
  const target = brandingAssetUrl(env, path, branding.updated_at);
  if (!target) return null;
  return Response.redirect(target, 302);
}

async function renderTalentPreview(request, env, profileId) {
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return null;

  let supabaseHost;
  try {
    supabaseHost = new URL(supabaseUrl).hostname;
  } catch {
    return null;
  }

  const endpoint = new URL(`${supabaseUrl}/rest/v1/talent_profiles`);
  endpoint.searchParams.set("select", "id,display_name,avatar_url,city,headline,bio,is_approved");
  endpoint.searchParams.set("id", `eq.${profileId}`);
  endpoint.searchParams.set("is_approved", "eq.true");
  endpoint.searchParams.set("limit", "1");

  let profileResponse;
  try {
    profileResponse = await fetch(endpoint, {
      headers: { apikey: publishableKey, Accept: "application/json" },
      signal: AbortSignal.timeout(4500),
    });
  } catch {
    return null;
  }
  if (!profileResponse.ok) return null;

  let profiles;
  try {
    profiles = await profileResponse.json();
  } catch {
    return null;
  }
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile || profile.is_approved !== true) return null;

  const assetResponse = await env.ASSETS.fetch(request);
  if (!assetResponse.ok) return assetResponse;
  const html = await assetResponse.text();
  const profileUrl = `${SITE_URL}/talent/${profileId}`;
  const branding = await getCurrentBranding(env);
  const currentLogo = branding ? brandingAssetUrl(env, branding.logo_path, branding.updated_at) : FALLBACK_IMAGE;
  const imageUrl = profile.avatar_url
    ? safeProfileImage(profile.avatar_url, supabaseHost)
    : (currentLogo || FALLBACK_IMAGE);
  const updatedHtml = replaceProfileMetadata(html, profile, profileUrl, imageUrl);
  const headers = new Headers(assetResponse.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("content-type", "text/html; charset=utf-8");
  // Avoid serving stale profile metadata to link-preview crawlers.
  headers.set("cache-control", "public, max-age=60, s-maxage=60");
  return new Response(updatedHtml, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Use the custom domain as the only public canonical address.
    if (url.hostname === "yuku-friends.yukusocial-indonesia.workers.dev") {
      url.hostname = "yukupriends.my.id";
      return Response.redirect(url.toString(), 301);
    }

    // Serve the signed Android APK through the official YUKU hostname.
    // Proxy the release asset instead of redirecting so browsers never see
    // the repository host as the download origin.
    if (url.pathname === "/downloads/YUKU-Android.apk" && (request.method === "GET" || request.method === "HEAD")) {
      const upstreamUrl = "https://github.com/yukusocialindonesia-cpu/YUKU-id/releases/download/android-latest/YUKU-Android.apk";
      const upstreamHeaders = new Headers();
      for (const header of ["range", "if-range"]) {
        const value = request.headers.get(header);
        if (value) upstreamHeaders.set(header, value);
      }

      let upstream;
      try {
        upstream = await fetch(upstreamUrl, {
          method: request.method,
          headers: upstreamHeaders,
          redirect: "follow",
        });
      } catch {
        return new Response("Unduhan APK YUKU sedang tidak tersedia. Silakan coba kembali.", {
          status: 502,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
      }

      if (!upstream.ok) {
        return new Response("File APK YUKU belum tersedia. Silakan coba kembali nanti.", {
          status: upstream.status,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
      }

      const headers = new Headers(upstream.headers);
      headers.set("content-type", "application/vnd.android.package-archive");
      headers.set("content-disposition", 'attachment; filename="YUKU-Android.apk"');
      headers.set("cache-control", "public, max-age=300");
      headers.set("x-content-type-options", "nosniff");
      return new Response(request.method === "HEAD" ? null : upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      });
    }

    const staticBrandAsset = {
      "/og-image.png": "logo",
      "/icon-192.png": "icon",
      "/icon-512.png": "icon",
      "/apple-touch-icon.png": "icon",
      "/yuku-logo-transparent.png": "logo",
      "/yuku-brand-logo.png": "logo",
      "/yuku-app-icon-transparent.png": "icon",
    }[url.pathname];
    if (request.method === "GET" && staticBrandAsset) {
      const redirect = await redirectBrandAsset(request, env, staticBrandAsset);
      if (redirect) return redirect;
    }

    const talentMatch = url.pathname.match(/^\/talent\/([^/]+)\/?$/);
    if (request.method === "GET" && talentMatch && PROFILE_ID_PATTERN.test(talentMatch[1])) {
      const preview = await renderTalentPreview(request, env, talentMatch[1]);
      if (preview) return preview;
    }

    return env.ASSETS.fetch(request);
  },
};
