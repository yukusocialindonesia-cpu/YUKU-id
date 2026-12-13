import { resolvePushAction } from "./webhook.ts";

Deno.test("routes the native Supabase notifications INSERT envelope to send", () => {
  const action = resolvePushAction({
    type: "INSERT",
    table: "notifications",
    schema: "public",
    record: { id: "notification-id", user_id: "recipient-id" },
    old_record: null,
  });
  if (action !== "send") throw new Error(`Expected send, received ${String(action)}`);
});

Deno.test("does not treat unrelated or malformed database events as push sends", () => {
  const unrelated = resolvePushAction({
    type: "INSERT",
    table: "profiles",
    schema: "public",
    record: { id: "row-id" },
  });
  const update = resolvePushAction({
    type: "UPDATE",
    table: "notifications",
    schema: "public",
    record: { id: "notification-id" },
  });
  const malformed = resolvePushAction({
    type: "INSERT",
    table: "notifications",
    schema: "public",
    record: [],
  });
  if (unrelated !== undefined || update !== undefined || malformed !== undefined) {
    throw new Error("Unexpected event was routed to the push sender");
  }
});

Deno.test("preserves explicit browser actions", () => {
  const action = resolvePushAction({ action: "subscribe" });
  if (action !== "subscribe") throw new Error(`Expected subscribe, received ${String(action)}`);
});
