import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { SignJWT, importPKCS8 } from "npm:jose@5.9.6";
import { resolvePushAction } from "./webhook.ts";

const allowedOrigin = Deno.env.get("APP_ORIGIN")?.replace(/\/$/, "");
const capacitorOrigins = new Set(["capacitor://localhost", "http://localhost", "https://localhost"]);
const isAllowedOrigin = (origin: string | null): boolean =>
  !origin || Boolean((allowedOrigin && origin === allowedOrigin) || capacitorOrigins.has(origin));

function responseHeaders(origin: string | null): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-yuku-push-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin",
  });
  if (origin && ((allowedOrigin && origin === allowedOrigin) || capacitorOrigins.has(origin))) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

const json = (body: Record<string, unknown>, status = 200, origin: string | null = null) =>
  new Response(JSON.stringify(body), { status, headers: responseHeaders(origin) });

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function constantTimeSecretEquals(expected: string, supplied: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [expectedDigest, suppliedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
  ]);
  const expectedBytes = new Uint8Array(expectedDigest);
  const suppliedBytes = new Uint8Array(suppliedDigest);
  let difference = 0;
  for (let index = 0; index < expectedBytes.length; index += 1) {
    difference |= expectedBytes[index] ^ suppliedBytes[index];
  }
  return difference === 0;
}

async function sendFcmMessage(token: string, title: string, body: string, url: string, notificationId: string): Promise<void> {
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("FCM service account is not configured.");
  const account = JSON.parse(raw) as { project_id?: string; client_email?: string; private_key?: string; token_uri?: string };
  if (!account.project_id || !account.client_email || !account.private_key) {
    throw new Error("FCM service account JSON is incomplete.");
  }
  const key = await importPKCS8(account.private_key, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience(account.token_uri || "https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const tokenResponse = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const tokenData = await tokenResponse.json() as { access_token?: string };
  if (!tokenResponse.ok || !tokenData.access_token) throw new Error("FCM OAuth token request failed.");
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenData.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, body },
        data: { url },
        android: {
          priority: "HIGH",
          notification: { channel_id: "yuku_notifications", sound: "default", tag: notificationId },
        },
      },
    }),
  });
  if (!response.ok) throw new Error(`FCM send failed with HTTP ${response.status}.`);
}


function getDefaultSecretKey(variable: string): string | null {
  const raw = Deno.env.get(variable);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = parsed.default;
    return typeof value === "string" && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin)) {
    return json({ ok: false, message: "Origin not allowed." }, 403);
  }
  if (request.method === "OPTIONS") {
    if (!origin || !isAllowedOrigin(origin)) return new Response("CORS is not configured.", { status: 403 });
    return new Response("ok", { headers: responseHeaders(origin) });
  }
  if (request.method !== "POST") return json({ ok: false, message: "Method not allowed" }, 405, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  // Supabase provides this legacy JWT key automatically to hosted Edge Functions.
  // It stays server-side and does not need to be added to custom Function Secrets.
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ ok: false, message: "Server configuration is incomplete." }, 500, origin);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, message: "Invalid JSON body." }, 400, origin);
  }

  const action = resolvePushAction(payload);

  if (action === "subscribe" || action === "unsubscribe" || action === "status" || action === "native_register" || action === "native_unregister" || action === "native_status") {
    const authorization = request.headers.get("Authorization");
    const anonKey = getDefaultSecretKey("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY");
    if (!authorization || !anonKey) return json({ ok: false, message: "Authentication required." }, 401, origin);

    const token = authorization.replace(/^Bearer\s+/i, "");
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ ok: false, message: "Session tidak valid. Silakan login kembali." }, 401, origin);
    const userId = userData.user.id;

    // This function uses service_role, so enforce account state explicitly.
    const { data: account, error: accountError } = await admin
      .from("users")
      .select("account_status")
      .eq("id", userId)
      .maybeSingle();
    if (accountError || !account || !["active", "pending_verification"].includes(account.account_status)) {
      return json({ ok: false, message: "Akun sedang dinonaktifkan dan tidak dapat mengelola notifikasi." }, 403, origin);
    }


    if (action === "native_register" || action === "native_unregister" || action === "native_status") {
      const token = typeof payload.token === "string" ? payload.token.trim() : "";
      if (token.length < 20 || token.length > 4096) {
        return json({ ok: false, message: "Token FCM perangkat tidak valid." }, 400, origin);
      }
      if (action === "native_status") {
        const { data: owned, error } = await admin.from("native_push_tokens")
          .select("user_id").eq("token", token).maybeSingle();
        if (error) return json({ ok: false, message: "Tidak dapat memeriksa status perangkat." }, 500, origin);
        return json({ ok: true, enabled: owned?.user_id === userId }, 200, origin);
      }
      if (action === "native_register") {
        const { data: existing, error: lookupError } = await admin.from("native_push_tokens")
          .select("user_id").eq("token", token).maybeSingle();
        if (lookupError) return json({ ok: false, message: "Gagal memeriksa token perangkat." }, 500, origin);
        if (existing && existing.user_id !== userId) {
          await admin.from("native_push_tokens").delete().eq("token", token);
        }
        const { error } = await admin.from("native_push_tokens").upsert({
          user_id: userId, token, platform: "android", updated_at: new Date().toISOString(),
        }, { onConflict: "token" });
        if (error) return json({ ok: false, message: "Gagal menyimpan token FCM." }, 500, origin);
        return json({ ok: true }, 200, origin);
      }
      const { error } = await admin.from("native_push_tokens").delete().eq("user_id", userId).eq("token", token);
      if (error) return json({ ok: false, message: "Gagal menghapus token perangkat." }, 500, origin);
      return json({ ok: true }, 200, origin);
    }

    if (action === "status") {
      const endpoint = typeof payload.endpoint === "string" ? payload.endpoint : "";
      if (!endpoint.startsWith("https://")) return json({ ok: false, message: "Alamat perangkat tidak valid." }, 400, origin);
      const { data: owned, error: ownershipError } = await admin
        .from("push_subscriptions")
        .select("user_id")
        .eq("endpoint", endpoint)
        .maybeSingle();
      if (ownershipError) return json({ ok: false, message: "Tidak dapat memeriksa status perangkat." }, 500, origin);
      return json({ ok: true, enabled: owned?.user_id === userId }, 200, origin);
    }

    if (action === "subscribe") {
      const subscription = payload.subscription as {
        endpoint?: string;
        expirationTime?: number | null;
        keys?: { p256dh?: string; auth?: string };
      } | undefined;
      const endpoint = subscription?.endpoint;
      const p256dh = subscription?.keys?.p256dh;
      const auth = subscription?.keys?.auth;
      if (!endpoint || !endpoint.startsWith("https://") || !p256dh || !auth) {
        return json({ ok: false, message: "Data langganan perangkat tidak valid." }, 400, origin);
      }

      const { data: existingEndpoint, error: lookupError } = await admin
        .from("push_subscriptions")
        .select("user_id")
        .eq("endpoint", endpoint)
        .maybeSingle();
      if (lookupError) return json({ ok: false, message: "Could not verify existing device registration." }, 500, origin);
      if (existingEndpoint && existingEndpoint.user_id !== userId) {
        return json({ ok: false, message: "Perangkat ini sudah terdaftar pada akun lain." }, 409, origin);
      }

      const { error } = await admin.from("push_subscriptions").upsert({
        user_id: userId,
        endpoint,
        p256dh,
        auth,
        expiration_time: subscription?.expirationTime ?? null,
        user_agent: request.headers.get("user-agent")?.slice(0, 500) ?? null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "endpoint" });

      if (error) return json({ ok: false, message: "Gagal menyimpan perangkat. Pastikan tabel push sudah dipasang." }, 500, origin);
      return json({ ok: true }, 200, origin);
    }

    const endpoint = typeof payload.endpoint === "string" ? payload.endpoint : "";
    if (!endpoint.startsWith("https://")) return json({ ok: false, message: "Alamat perangkat tidak valid." }, 400, origin);
    const { error } = await admin.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", endpoint);
    if (error) return json({ ok: false, message: "Gagal menghapus perangkat." }, 500, origin);
    return json({ ok: true }, 200, origin);
  }

  if (action === "send") {
    const expectedSecret = Deno.env.get("YUKU_PUSH_WEBHOOK_SECRET");
    const suppliedSecret = request.headers.get("x-yuku-push-secret");
    if (
      !expectedSecret ||
      !suppliedSecret ||
      !(await constantTimeSecretEquals(expectedSecret, suppliedSecret))
    ) {
      return json({ ok: false, message: "Unauthorized webhook." }, 401, origin);
    }

    const notificationId =
      typeof payload.notification_id === "string" ? payload.notification_id :
      typeof (payload.record as Record<string, unknown> | undefined)?.id === "string"
        ? (payload.record as Record<string, unknown>).id as string
        : null;
    if (!notificationId) return json({ ok: false, message: "notification_id is required." }, 400, origin);

    const { data: notification, error: notificationError } = await admin
      .from("notifications")
      .select("id, user_id, title, message, metadata")
      .eq("id", notificationId)
      .maybeSingle();
    if (notificationError || !notification) return json({ ok: false, message: "Notification not found." }, 404, origin);

    const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    const subject = Deno.env.get("VAPID_SUBJECT");
    const webPushConfigured = Boolean(publicKey && privateKey && subject);
    if (webPushConfigured) webpush.setVapidDetails(subject!, publicKey!, privateKey!);
    const { data: subscriptions, error: subscriptionsError } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", notification.user_id);
    if (subscriptionsError) return json({ ok: false, message: "Could not load device subscriptions." }, 500, origin);

    const metadata = notification.metadata as Record<string, unknown> | null;
    const route = metadata?.route;
    // Chat content must never be exposed in OS notifications or lock-screen previews,
    // including notifications created by older database triggers.
    const isBookingChatNotification =
      typeof metadata?.message_id === "string" &&
      typeof metadata?.booking_id === "string";
    const eventKey = typeof metadata?.event_key === "string" ? metadata.event_key : null;
    const notificationTitle = typeof notification.title === "string"
      ? notification.title.trim().slice(0, 72)
      : "Notifikasi YUKU";
    const notificationBody = isBookingChatNotification
      ? "Ada pesan baru. Buka YUKU untuk membaca percakapan."
      : typeof notification.message === "string"
        ? notification.message.trim().slice(0, 140)
        : "Ada pembaruan baru di akun YUKU Anda.";
    const pushPayload = JSON.stringify({
      title: notificationTitle,
      body: notificationBody,
      icon: "/yuku-app-icon-transparent.png",
      badge: "/icon-192.png",
      url: typeof route === "string" && route.startsWith("/") ? route : "/",
      // One event key replaces repeated OS cards for the same logical event.
      // Distinct events retain their own notification identity.
      tag: eventKey ?? notification.id,
      renotify: false,
    });

    let sent = 0;
    let expired = 0;
    let skipped = 0;
    const deliveryErrors: string[] = [];
    for (const subscription of (webPushConfigured ? subscriptions ?? [] : [])) {
      const claimToken = crypto.randomUUID();
      const { data: claimed, error: claimError } = await admin.rpc("claim_yuku_push_delivery", {
        p_notification_id: notification.id,
        p_endpoint: subscription.endpoint,
        p_claim_token: claimToken,
      });
      if (claimError) {
        deliveryErrors.push("claim_failed");
        continue;
      }
      if (claimed !== true) {
        skipped += 1;
        continue;
      }

      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, pushPayload);
        const { error: completeError } = await admin
          .from("yuku_push_deliveries")
          .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
          .eq("notification_id", notification.id)
          .eq("endpoint", subscription.endpoint)
          .eq("claim_token", claimToken);
        if (completeError) deliveryErrors.push("completion_record_failed");
        else sent += 1;
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        const message = error instanceof Error ? error.message.slice(0, 500) : "Push delivery failed";
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
          await admin.from("yuku_push_deliveries")
            .update({ status: "sent", sent_at: new Date().toISOString(), last_error: "subscription_expired" })
            .eq("notification_id", notification.id)
            .eq("endpoint", subscription.endpoint)
            .eq("claim_token", claimToken);
          expired += 1;
        } else {
          await admin.from("yuku_push_deliveries")
            .update({ status: "failed", last_error: message })
            .eq("notification_id", notification.id)
            .eq("endpoint", subscription.endpoint)
            .eq("claim_token", claimToken);
          deliveryErrors.push("delivery_failed");
        }
      }
    }


    let nativeSent = 0;
    let nativeFailed = 0;
    let nativeSkipped = 0;
    const { data: nativeTokens, error: nativeTokensError } = await admin
      .from("native_push_tokens")
      .select("token")
      .eq("user_id", notification.user_id);
    if (nativeTokensError) {
      deliveryErrors.push("native_token_lookup_failed");
    } else {
      for (const device of nativeTokens ?? []) {
        const tokenHash = await sha256Hex(device.token);
        const claimToken = crypto.randomUUID();
        const { data: claimed, error: claimError } = await admin.rpc("claim_yuku_native_push_delivery", {
          p_notification_id: notification.id,
          p_user_id: notification.user_id,
          p_token_hash: tokenHash,
          p_claim_token: claimToken,
        });

        if (claimError) {
          nativeFailed += 1;
          deliveryErrors.push("native_claim_failed");
          continue;
        }
        if (claimed !== true) {
          nativeSkipped += 1;
          continue;
        }

        try {
          await sendFcmMessage(
            device.token,
            notificationTitle,
            notificationBody,
            typeof route === "string" && route.startsWith("/") ? route : "/",
            eventKey ?? notification.id,
          );
          const { error: completeError } = await admin
            .from("yuku_native_push_deliveries")
            .update({
              status: "sent",
              sent_at: new Date().toISOString(),
              error_code: null,
              updated_at: new Date().toISOString(),
            })
            .eq("notification_id", notification.id)
            .eq("token_hash", tokenHash)
            .eq("claim_token", claimToken)
            .eq("status", "pending");

          if (completeError) {
            nativeFailed += 1;
            deliveryErrors.push("native_completion_record_failed");
          } else {
            nativeSent += 1;
          }
        } catch (error) {
          nativeFailed += 1;
          const message = error instanceof Error ? error.message : "FCM delivery failed";
          const errorCode = message.includes("not configured") ? "fcm_not_configured" : "fcm_delivery_failed";
          const { error: failureRecordError } = await admin
            .from("yuku_native_push_deliveries")
            .update({
              status: "failed",
              error_code: errorCode,
              updated_at: new Date().toISOString(),
            })
            .eq("notification_id", notification.id)
            .eq("token_hash", tokenHash)
            .eq("claim_token", claimToken)
            .eq("status", "pending");
          deliveryErrors.push(failureRecordError ? "native_failure_record_failed" : errorCode);
        }
      }
    }

    return json({
      ok: deliveryErrors.length === 0,
      sent,
      expired,
      skipped,
      native_sent: nativeSent,
      native_failed: nativeFailed,
      native_skipped: nativeSkipped,
      failed: deliveryErrors.length,
    }, deliveryErrors.length === 0 ? 200 : 500, origin);
  }

  return json({ ok: false, message: "Unknown action." }, 400, origin);
});
