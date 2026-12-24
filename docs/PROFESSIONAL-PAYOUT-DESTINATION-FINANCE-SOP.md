# Finance SOP — Professional provider payout destination review

Status: required operational control. This procedure does not enable Professional checkout or payouts.

## Provider submission

1. Provider uploads one proof file to the private `professional-payout-verification-documents` bucket under `<provider-user-id>/ownership/`.
2. Accepted formats: PDF, JPEG, PNG, or WebP; maximum 5 MB.
3. Provider submits bank name, numeric account number, account-holder name, and the exact uploaded object path through `submit_professional_payout_destination(...)`.
4. The database requires an active account, complete and approved Professional profile, and verified KTP.
5. Account-holder name must match the verified legal KTP name after case and punctuation normalization. This automated comparison does not replace manual evidence review.
6. A provider may have only one pending review at a time. If a replacement is pending, the previously verified destination remains active until Finance approves the replacement.

## Finance review

Only an authenticated Admin with the Finance permission may list and review pending destinations.

For every pending destination, Finance must:

- Open the evidence object from the private bucket using the authenticated Finance session.
- Confirm the evidence is a credible bank-issued source (bank book, account statement, or official banking application screen).
- Confirm the bank name and account number shown in the evidence match the submitted destination.
- Confirm the account-holder name shown in the evidence matches the verified KTP legal name shown in the Finance queue.
- Reject unclear, cropped, altered, contradictory, or unverifiable evidence and provide a reason of at least five characters.
- Approve only after all three comparisons (bank, account number, account-holder name) pass.

Do not copy raw bank account details or evidence contents into audit notes, support tickets, chat, or general Admin comments. The rejection reason is stored on the private destination record. The database audit event stores only provider ID, destination ID, and status transition.

## State and payout behavior

- A submitted destination starts as `pending_review` and cannot be used for a payout.
- Finance approval changes it to `verified`; only then can a new Professional payout request snapshot it.
- Rejection requires a reason. The provider must submit a new destination and evidence to try again.
- When a replacement is approved, the previous verified destination becomes `superseded`. Existing payout requests retain their immutable bank snapshot and destination ID.
- Finance review does not itself create earnings, release escrow, enable checkout, or trigger a transfer.
- Professional payout remains disabled until the complete booking, payment, escrow, refund, dispute, and payout release gates pass.

## Privacy controls

- The evidence bucket is private.
- Providers can upload and read only within their own user-ID folder.
- Finance can read evidence for manual review; other Admin permission groups have no read policy from this migration.
- No public read, object update, or object delete policy is created.
- Destination records have RLS enabled and no direct table grants to anon/authenticated. RPCs are the only client-facing database access path.
- Provider status response masks all but the last four account-number digits. New payout requests use the server-held verified destination; the client does not need to retrieve or resubmit the full account number.
- RPCs use an empty search path, derive actor identity from `auth.uid()`, and are executable only by authenticated users.
