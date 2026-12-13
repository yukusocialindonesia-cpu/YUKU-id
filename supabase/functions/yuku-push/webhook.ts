export function resolvePushAction(payload: Record<string, unknown>): string | undefined {
  // Browser actions are explicit. Database Webhook inserts use Supabase's
  // native { type, table, schema, record } envelope instead.
  if (typeof payload.action === "string") return payload.action;

  const record = payload.record;
  const isNotificationInsert =
    payload.type === "INSERT" &&
    payload.schema === "public" &&
    payload.table === "notifications" &&
    typeof record === "object" &&
    record !== null &&
    !Array.isArray(record) &&
    typeof (record as Record<string, unknown>).id === "string";

  return isNotificationInsert ? "send" : undefined;
}
