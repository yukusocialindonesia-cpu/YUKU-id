# Professional Service Quote Lifecycle

This phase implements the customer/provider negotiation record for custom-scope Professional Services.

## Customer flow
1. Customer submits a brief of 20–5,000 characters for an active, approved professional listing.
2. The request is visible only to that customer and the assigned provider.
3. Provider submits one fixed offer amount, explanation, and optional expiry.
4. Customer accepts the offer before expiry. Acceptance records the agreed amount only.

## RPCs
- `create_professional_quote_request(uuid,text)`
- `submit_professional_quote_offer(uuid,bigint,text,timestamptz)`
- `accept_professional_quote_offer(uuid)`

All state transitions run through authenticated SECURITY DEFINER RPCs. Direct client writes are revoked. Both request and event history tables have RLS and participant-only reads. Event rows are append-only from the client perspective.

## Explicit boundary
An accepted quote is **not** a booking. This phase does not:
- insert into `public.bookings`;
- create payment instructions or accept payment;
- calculate or settle commission;
- release escrow, process refunds, or authorize payout.

The shared booking lifecycle still needs provider-beneficiary settlement, customer completion confirmation, disputes/refunds, and all booking consumers before an accepted quote can become a payable booking. Existing activity booking remains untouched.

## Release gate
Run the Supabase local migration replay and `professional_service_quote_lifecycle_contract.sql`. Do not apply this migration to Production or expose the UI until staging validation and end-to-end integration are complete.
