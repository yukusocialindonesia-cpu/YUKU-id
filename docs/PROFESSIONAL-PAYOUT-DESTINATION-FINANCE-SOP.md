# Finance SOP — Professional provider payout destination review

Status: required operational control; this document does not enable Professional checkout or payouts.

## Provider submission

1. The provider uploads one proof file to the private `professional-payout-evidence` bucket under their own user-ID folder.
2. Accepted evidence formats are PDF, JPEG, PNG, or WebP, with a 5 MB maximum.
3. The provider submits bank name, account number, account-holder name, and the uploaded object path through `submit_professional_provider_payout_destination(...)`.
4. The database requires an active, complete, approved Professional provider profile and a verified KTP.
5. The submitted account-holder name must match the verified legal name after case and punctuation normalization. This automatic comparison does not replace manual evidence review.

## Finance review

Only an active Admin with the Finance permission may use the Finance destination queue and review RPC.

For every pending destination, Finance must:
- Open the evidence object from the private bucket using the authenticated Finance session.
- Confirm the evidence is from a credible bank-issued source (bank book, account statement, or official banking application screen).
- Confirm the bank name and account number shown in the evidence match the submitted destination.
- Confirm the account-holder name shown in the evidence matches the verified KTP legal name shown in the Finance queue.
- Reject unclear, cropped, altered, contradictory, or unverifiable evidence and provide a reason of at least five characters.
- Approve only after all three comparisons (bank, account number, account-holder name) pass.

Do not copy raw bank account details or evidence contents into audit notes, support tickets, chat, or general Admin comments. The database audit event stores only destination ID, provider ID, and status transition.

## State and payout behavior

- A submitted destination starts as `pending_review` and cannot be used for a payout.
- Finance approval changes it to `verified`; only then can a new Professional payout request snapshot it.
- Rejection requires a reason. The provider must submit a new destination/evidence to try again.
- A replacement submission supersedes the previous pending or verified destination. Existing payout requests retain their immutable bank snapshot and destination ID.
- Finance review does not itself create earnings, release escrow, enable checkout, or trigger a transfer.
- Professional payout remains disabled until the complete booking, payment, escrow, refund, dispute, and payout release gates pass.

## Privacy controls

- The evidence bucket is private.
- Authenticated providers can upload and read only within their own user-ID folder.
- Finance can read evidence for manual review; other Admin permission groups have no policy grant from this migration.
- No public read, object update, or object delete policy is created.
- Destination records have RLS enabled and no direct table grants to anon/authenticated. RPCs are the only client-facing access path.
- RPCs use an empty search path, derive the actor from `auth.uid()`, and are executable only by authenticated users.
