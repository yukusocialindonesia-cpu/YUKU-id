# YUKU Professional Services — Provider Availability Contract

Status: implementation contract; no migration or runtime behavior is enabled by this document.

## Scope

Availability is configured per approved professional service listing. A provider may have more than one listing, and each listing may have a different service city, delivery mode, or timezone. Do not use the legacy Talent availability table as a substitute.

## Timezone and working windows

- Every listing that can be booked must have an explicit IANA timezone (for example, `Asia/Jakarta`, `Asia/Makassar`, or `Asia/Jayapura`). Do not infer a timezone from a city string or the customer's device.
- For `per_day`, one quantity is one local calendar date, 09:00–17:00 in the listing's stored timezone. Multi-day bookings cover each consecutive calendar date in that same timezone.
- For `per_hour` and `per_session`, availability is expressed as local weekly windows and converted to UTC by the server for a requested date. Requested service start/end must fit fully inside an open window.
- Windows cannot cross local midnight. Providers create two windows if availability spans midnight.
- Invalid or unknown IANA timezone names fail closed.

## Schedule model

The implementation should use two distinct concepts:

1. **Weekly recurring windows**, keyed by professional listing and ISO weekday (Monday=1 through Sunday=7), with one or more local start/end times. Multiple non-overlapping windows per weekday are allowed.
2. **Date overrides**, keyed by listing and local calendar date. An override has one of two explicit modes:
   - `closed`: the listing is unavailable for the entire local date.
   - `custom`: the override replaces the weekly windows for that date with one or more custom local windows. An empty custom window set means closed.

Precedence is strict: an explicit date override replaces weekly availability for that date; otherwise weekly availability applies. Missing weekly configuration means unavailable, never “always available”.

## Provider controls

- Provider can read and manage only schedule rows for listings they own.
- Schedule editing is available only for approved listings; inactive or suspended listings cannot be made bookable by schedule changes.
- Save operations validate time order, weekday/date, timezone, duplicate windows, and overlapping windows.
- A schedule update affects future availability only. It must not rewrite a paid booking snapshot.
- Provider must be shown the timezone prominently when editing the schedule.

## Booking-time enforcement

Availability display is informational. The dedicated professional booking RPC must revalidate everything inside one database transaction:

1. Lock the professional listing and provider scheduling scope.
2. Re-read listing approval/active state and the snapshotted listing timezone.
3. Convert the requested local date/time to UTC on the server, rejecting ambiguous or nonexistent local times.
4. Confirm every requested interval is fully covered by the effective schedule (date override first, weekly fallback second).
5. Reject overlap with any active/reserved professional booking, including concurrent checkout attempts.
6. Reserve the interval atomically before returning a pending-payment booking.
7. Expire/release the reservation only through the authoritative payment-expiry/cancellation transition; do not rely on client timers.

For per-day reservations, lock and validate every booked calendar date and reserve the entire 09:00–17:00 interval on each date. A multi-day booking must fail atomically if any single date is closed, partially covered, or already reserved.

## Concurrency and privacy

- Do not rely on a frontend availability check, a preflight SELECT, or an unlocked overlap query.
- Serialize reservation attempts per provider/listing using a database-safe lock and enforce a database-level conflict invariant where supported. The chosen lock key and exclusion strategy must be covered by two-customer race tests.
- Do not expose private provider calendar details, customer names, booking IDs, or exact reasons for unavailability to public visitors. Public discovery may show only coarse available/unavailable hints.
- RLS must prevent customers and unrelated providers from reading or editing another provider's schedule. Privileged booking logic may inspect schedule only through narrowly scoped server-side code.

## Required tests

- Weekly windows, multiple windows, closed date override, custom date override, and override precedence.
- No schedule configured means unavailable.
- Asia/Jakarta, Asia/Makassar, Asia/Jayapura boundaries and customer device timezone mismatch.
- Invalid IANA timezone, ambiguous/nonexistent local time, local midnight crossing, and daylight-saving edge cases for any future supported timezone.
- Per-day one-date and multi-date booking, including a single unavailable middle date.
- Exact-boundary bookings, adjacent non-overlapping bookings, partial overlap, duplicate requests, and two simultaneous customer checkout attempts.
- Listing deactivation or schedule edits between browse and checkout.
- RLS owner, unrelated authenticated user, anonymous visitor, Support/Admin and service-role access.
- Payment expiry, cancellation, and failed payment release the reservation exactly once; settled escrow preserves the booking reservation until completion/cancellation.

## Release boundary

This contract does not create a booking, enable checkout, or change Production. Schedule tables, provider UI, booking reservation RPC, and concurrency tests must be implemented and validated together before the booking CTA can be enabled.
