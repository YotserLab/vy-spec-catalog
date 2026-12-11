# Spec (generated; do not edit)

**Document signing platform where senders prepare envelopes with fields, invite recipients by email and collect legally binding signatures with a full audit trail.**  (size M)

**Users:** sender: User who creates the document, places fields and sends it for signature; signer: Recipient who receives a signing link and signs or rejects the document; team_manager: Team member with manager-or-above role who can cancel and manage team documents; api_client: External integration acting through the API with organisation tokens

**Scope:** envelope creation, send validations and status lifecycle; recipient roles, signing order, tokens, expiration and reminders; field insertion, signing completion, rejection and document sealing; audit trail events, diffs and the completion certificate

**Out of scope:** user authentication, passkeys and organisation SSO; billing, subscription claims and plan enforcement internals; template creation workflows and direct template links; CSC/TSP qualified electronic signature provider integration details; embedding and white-labeling for platform customers

## envelopes (ENV) - Lifecycle of a document envelope from draft preparation through sending to its terminal states.
- **Envelope**: id, secondaryId, externalId, type, title, status, source, visibility, signatureLevel, qrToken, userId, teamId, folderId, completedAt, deletedAt, createdAt, updatedAt
- **EnvelopeItem**: id, title, order, documentDataId, envelopeId
- **DocumentMeta**: id, subject, message, timezone, dateFormat, redirectUrl, signingOrder, distributionMethod, language, typedSignatureEnabled, uploadSignatureEnabled, drawSignatureEnabled
- States Envelope: draft -> pending -> completed | rejected | cancelled ; completed, rejected and cancelled are terminal
- `ENV-R01` Envelope status is one of DRAFT, PENDING, COMPLETED, REJECTED or CANCELLED; sending transitions the envelope from DRAFT to PENDING.
- `ENV-R02` Sending requires at least one recipient and at least one envelope item; a document with no recipients or no items cannot be sent.
- `ENV-R03` A completed document can never be re-sent.
- `ENV-R04` Only PENDING documents can be cancelled; cancelling requires the caller to be the owner or a team member with manager-or-above role.
- `ENV-R05` When the organisation claim sets a recipient count limit above zero, sending a document with more recipients than the limit is rejected with status 400.
- `ENV-R06` Documents are soft deleted via deletedAt rather than removed; recipients of a deleted document see their copy marked with documentDeletedAt.
- `ENV-R07` Document visibility scopes access to EVERYONE in the team, MANAGER_AND_ABOVE or ADMIN; cancel and manage operations always require owner or manager-or-above regardless of visibility.
- `ENV-R08` Envelopes created from a disabled sender account cannot be sent, distributed or auto-sent by templates; every send path asserts the sender is not disabled.
- `ENV-R09` For qualified-signature (TSP) envelopes, a PARALLEL signing order is coerced to SEQUENTIAL at send time because overlapping signers would invalidate each other's signature byte ranges.
- `ENV-R10` The envelope distribution method is EMAIL or NONE; with NONE no signing invitation emails are sent to recipients.

**Stories:**
- `ENV-UC01` [P1] Sender prepares a document and sends it for signature (ENV-R01, ENV-R02, ENV-R08)
  - Given a draft with recipients and items, when the sender sends it, then the status becomes PENDING
  - Given a draft without recipients, when the sender tries to send, then the send fails
- `ENV-UC02` [P1] Team manager cancels a pending document (ENV-R04, ENV-R07)
  - Given a pending document, when a manager cancels it, then the status becomes CANCELLED
  - Given a completed document, when cancellation is attempted, then it is rejected because only pending documents can be cancelled
  - Given a regular team member who is not the owner, when they try to cancel, then they are unauthorized
- `ENV-UC03` [P2] Sender hits the organisation recipient limit (ENV-R05)
  - Given a recipient limit of 5 and a document with 6 recipients, when sending, then it is rejected with RECIPIENT_LIMIT_EXCEEDED
- `ENV-UC04` [P2] Sender deletes a document and recipients lose access (ENV-R06)
  - Given a sent document, when the sender deletes it, then recipient copies are marked deleted and the record remains soft deleted
- `ENV-UC05` [P3] Qualified signature envelope forces sequential order (ENV-R09)
  - Given a TSP envelope configured as PARALLEL, when it is sent, then the signing order is coerced to SEQUENTIAL

## recipients (RCP) - Recipient roles, per-recipient tokens, signing order, expiration windows and automated reminders.
- **Recipient**: id, envelopeId, email, name, token, role, signingOrder, readStatus, signingStatus, sendStatus, sentAt, signedAt, expiresAt, lastReminderSentAt, nextReminderAt, reminderCount, rejectionReason
- States Recipient: not_sent -> sent -> opened -> signed | rejected ; recipient expires when expiresAt passes without signing
- `RCP-R01` Recipient role is one of CC, SIGNER, VIEWER, APPROVER or ASSISTANT, defaulting to SIGNER; CC recipients receive a copy but do not sign.
- `RCP-R02` Each recipient has an opaque token that authorizes their signing link; signing actions are scoped to the recipient bearing that token.
- `RCP-R03` Signing order is PARALLEL by default; in SEQUENTIAL mode a recipient may only complete when all recipients in earlier steps have completed, otherwise rejected with status 400.
- `RCP-R04` Recipients sharing the same numeric signingOrder form one step and may act in parallel; recipients without a signing order sort after all numbered recipients and among themselves by id.
- `RCP-R05` The signing window expiration defaults to 3 months from sending when not configured; it can be set in days, weeks, months or years, or disabled entirely which means never expires.
- `RCP-R06` Any signing or rejection attempt after expiresAt is rejected with RECIPIENT_EXPIRED.
- `RCP-R07` Automated reminders default to a first reminder 5 days after sending, repeating every 2 days.
- `RCP-R08` Automated reminders stop after 5 reminders or 30 days from the original send, whichever comes first; a manual resend resets the reminder count and re-arms the chain.
- `RCP-R09` CC recipients are automatically marked as signed during sealing so they never block completion.
- `RCP-R10` The ASSISTANT role may prefill fields on behalf of other recipients but does not produce signatures of their own.

**Stories:**
- `RCP-UC01` [P1] Signer opens the email link and signs within the window (RCP-R02, RCP-R05, RCP-R06)
  - Given a valid token and an unexpired window, when the signer completes, then the recipient is marked signed
  - Given expiresAt in the past, when the signer tries to sign, then it is rejected with RECIPIENT_EXPIRED
- `RCP-UC02` [P1] Sequential signers act strictly in turn (RCP-R03, RCP-R04)
  - Given a sequential document, when the second signer tries before the first completes, then completion is rejected with 400
  - Given two recipients sharing signingOrder 1, when one completes, then the other may still complete in parallel
- `RCP-UC03` [P2] Signer receives automated reminders until they sign (RCP-R07, RCP-R08)
  - Given default settings, when 5 days pass without signing, then the first reminder is sent
  - Given 5 reminders already sent, when the next reminder is due, then no further reminder is sent
  - Given a manual resend after reminders stopped, when the resend happens, then the reminder count resets
- `RCP-UC04` [P2] CC recipient receives the final copy without signing (RCP-R01, RCP-R09)
  - Given a document with only one signer and one CC, when the signer completes, then sealing treats the CC recipient as signed
- `RCP-UC05` [P3] Assistant prepares fields for executives (RCP-R10)
  - Given an assistant recipient, when they prefill fields, then the document records prefilled fields without an assistant signature

## signing (SGN) - Field insertion, recipient completion, rejection and the final sealing of the signed PDF.
- **Field**: id, secondaryId, envelopeId, envelopeItemId, recipientId, type, page, positionX, positionY, width, height, customText, inserted
- **Signature**: id, created, recipientId, fieldId, signatureImageAsBase64, typedSignature
- States Field: placed -> inserted (inserted is reversible by the recipient until completion) | prefilled
- `SGN-R01` Field types are exactly SIGNATURE, FREE_SIGNATURE, INITIALS, NAME, EMAIL, DATE, TEXT, NUMBER, RADIO, CHECKBOX and DROPDOWN.
- `SGN-R02` Field positions use 1-based page numbers with decimal x, y, width and height coordinates relative to the page.
- `SGN-R03` A recipient can only complete a document in PENDING status; attempting on a draft, completed, rejected or cancelled document returns a typed error with status 400.
- `SGN-R04` Completion is idempotent per recipient - a duplicate or retried completion of an already signed recipient raises RECIPIENT_ALREADY_SIGNED which the router resolves idempotently instead of double-signing.
- `SGN-R05` A recipient who has rejected the document can never complete it afterwards.
- `SGN-R06` When document or recipient access auth requires two-factor authentication, completion without a validated 2FA proof is rejected as unauthorized.
- `SGN-R07` Uninserted DATE fields of the completing recipient are auto-inserted with the completion date during finalization.
- `SGN-R08` Rejecting requires the document to be PENDING and the recipient to still be NOT_SIGNED; rejection records a mandatory reason and marks the recipient REJECTED.
- `SGN-R09` The document is sealed when every non-CC recipient is signed or any recipient has rejected; a rejection during sealing produces a rejected document with a rejection stamp on the PDF.
- `SGN-R10` Sealing embeds all inserted field values into the PDF, cryptographically signs the final document and generates the completion certificate with the audit trail.
- `SGN-R11` When the document allows dictating the next signer, the completing recipient may provide the name and email of the next recipient.
- `SGN-R12` Each signature field produces at most one Signature row because the signature-field link is unique per field.

**Stories:**
- `SGN-UC01` [P1] Signer fills all required fields and completes the document (SGN-R03, SGN-R07, SGN-R12)
  - Given a pending document, when the signer inserts all required fields and completes, then the recipient becomes SIGNED
  - Given an uninserted date field, when the signer completes, then the date field is auto-inserted with the completion date
- `SGN-UC02` [P1] Signer rejects the document with a reason (SGN-R08, SGN-R09)
  - Given a pending document, when the signer rejects with a reason, then the recipient is REJECTED and sealing produces a rejected document
  - Given an already signed recipient, when rejection is attempted, then it fails because the recipient already actioned the document
- `SGN-UC03` [P1] Last signer completion triggers the sealed final document (SGN-R09, SGN-R10)
  - Given all other recipients signed, when the last signer completes, then the envelope becomes COMPLETED with a signed PDF and certificate
- `SGN-UC04` [P2] Signer completes with enforced two-factor authentication (SGN-R06)
  - Given required 2FA and no validation proof, when the signer completes, then it is rejected as unauthorized
- `SGN-UC05` [P2] Retried completion request does not corrupt state (SGN-R04)
  - Given a completion request retried after success, when it arrives again, then it resolves without duplicating signatures
- `SGN-UC06` [P3] Signer dictates the next recipient (SGN-R11)
  - Given dictation enabled, when the signer completes providing a new email, then the next signer is created with that email

## audit (AUD) - Immutable audit trail recording every document event and field-level diff, materialized into the completion certificate.
- **DocumentAuditLog**: id, envelopeId, createdAt, type, data, name, email, userId, userAgent, ipAddress
- `AUD-R01` Every audit entry records the actor identity (name, email, user id when available) plus the request IP address and user agent.
- `AUD-R02` The audit trail distinguishes document lifecycle events (created, sent, completed, cancelled, deleted, recipient rejected, recipient completed, recipient expired) from modification events (field, recipient and content created, updated or deleted).
- `AUD-R03` Recipient-level events include DOCUMENT_OPENED and DOCUMENT_VIEWED tracked per recipient token.
- `AUD-R04` Modification entries carry structured diffs with from and to values, such as field position and dimension changes or recipient name, email and role changes.
- `AUD-R05` Email dispatch events are audit-logged with the email type (signing request, view request, approve request, assisting request, CC, completion or reminder).
- `AUD-R06` Two-factor access authentication events are logged separately for requested, validated and failed attempts.
- `AUD-R07` At sealing time a certificate PDF is generated embedding the audit trail and a QR verification token tied to the document.
- `AUD-R08` Deleting the document does not delete its audit logs; the log rows survive with the envelope reference set to null.

**Stories:**
- `AUD-UC01` [P1] Sender reviews the full history of a completed document (AUD-R01, AUD-R02, AUD-R07)
  - Given a completed document, when the sender opens the audit trail, then creation, send, open, field insertion and completion events are all present with timestamps
  - Given the certificate download, when opened, then it contains the audit trail and a QR verification token
- `AUD-UC02` [P1] Field move is recorded with before and after positions (AUD-R04)
  - Given a field moved in the editor, when the document is saved, then an audit entry contains the from and to page and coordinates
- `AUD-UC03` [P2] Failed 2FA attempts are visible in the trail (AUD-R06)
  - Given a failed 2FA validation, when the audit trail is read, then a DOCUMENT_ACCESS_AUTH_2FA_FAILED entry exists
- `AUD-UC04` [P2] Reminder emails are distinguishable from signing requests (AUD-R05)
  - Given a reminder sent 5 days after the request, when the trail is read, then the reminder entry has email type REMINDER distinct from SIGNING_REQUEST
- `AUD-UC05` [P3] Audit survives document deletion (AUD-R08)
  - Given a deleted document, when audit rows are queried, then the entries still exist detached from the envelope

## Non-functional
- `NF01` Every state-changing operation on a pending envelope is performed inside a database transaction that re-validates the status after locking the envelope row.
- `NF02` Audit log entries capture the actor name, email, user id, IP address and user agent together with the event payload.
- `NF03` Signed PDFs are sealed with a cryptographic signature and accompanied by a generated certificate containing the audit trail and a QR verification token.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 17e302a on main; coverage is partial (signing flow, recipients, state machine, audit trail).
- `A02` The legacy numeric document id and the envelope secondaryId are treated as one identity; envelope internals (v2) are described only where they change behavior.

## Constraints
- **team**: na: upstream open-source project (documenso/documenso); no single delivery team
- **deadline**: na: upstream open-source project; no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; operators fund their own infra
- **infra_allowed**: ['node.js runtime (react router app, trpc api)', 'postgresql database via prisma', 'transactional email provider', 'csc/tsp signature provider (optional)']
- **infra_forbidden**: []

## Technical plan
- **app**: TypeScript monorepo; React Router app (apps/remix) with tRPC routers (packages/trpc) behind a Hono adapter
- **orm**: Prisma schema and migrations (packages/prisma)
- **database**: PostgreSQL
- **pdf**: Server-side PDF composition and cryptographic sealing for signed documents and certificates
- **email**: Transactional email provider abstraction for signing links and reminders
- `D01` Prisma schema-first models on PostgreSQL as the single system of record
  - because: Envelope, recipient, field and audit rows share transactions; Prisma migrations keep schema reviewable (NF01 requires transactional status re-validation)
  - rejected: Document-store or per-envelope file storage as primary state
  - accepted_loss: PDF binaries live in object storage referenced by rows, not in the DB
  - revisit_when: Document volume demands a dedicated blob pipeline
- `D02` tRPC typed routers shared between React Router loaders and API consumers
  - because: One typed contract removes client/server drift for envelope and signing operations
  - rejected: Separate REST + generated client stacks
  - accepted_loss: tRPC couples clients to the TypeScript server; OpenAPI needs trpc-to-openapi
  - revisit_when: Non-TypeScript clients become first-class consumers
- `D03` Every state-changing envelope operation locks the row and re-validates status inside one transaction
  - because: Concurrent sign/reject/cancel races must not double-complete an envelope (NF01)
  - rejected: Check-then-act status updates outside a transaction
  - accepted_loss: Lock contention on hot envelopes; mitigated by short transactions
  - revisit_when: never expected; correctness beats throughput here
- `D04` Append-only audit log capturing actor name, email, user id, IP and user agent per event
  - because: Signed documents need a legally defensible trail; the log feeds the completion certificate (NF02, NF03)
  - rejected: Mutable audit fields or audit data reconstructed after the fact
  - accepted_loss: Audit table grows unboundedly; needs archival strategy
  - revisit_when: Audit retention requirements exceed Postgres comfort zone

## Data model
- **Envelope**: id, secondaryId, externalId, type, title, status, source, visibility, signatureLevel, qrToken, userId, teamId, folderId, completedAt, deletedAt, createdAt, updatedAt
  - envelopeId -> EnvelopeItem (one-to-many)
  - envelopeId -> Recipient (one-to-many)
  - envelopeId -> Field (one-to-many)
  - envelopeId -> DocumentAuditLog (one-to-many)
- **EnvelopeItem**: id, title, order, documentDataId, envelopeId
  - envelopeId -> Envelope (many-to-one)
- **DocumentMeta**: id, subject, message, timezone, dateFormat, redirectUrl, signingOrder, distributionMethod, language, typedSignatureEnabled, uploadSignatureEnabled, drawSignatureEnabled
- **Recipient**: id, envelopeId, email, name, token, role, signingOrder, readStatus, signingStatus, sendStatus, sentAt, signedAt, expiresAt, lastReminderSentAt, nextReminderAt, reminderCount, rejectionReason
  - envelopeId -> Envelope (many-to-one)
- **Field**: id, secondaryId, envelopeId, envelopeItemId, recipientId, type, page, positionX, positionY, width, height, customText, inserted
  - envelopeId -> Envelope (many-to-one)
  - envelopeItemId -> EnvelopeItem (many-to-one)
  - recipientId -> Recipient (many-to-one)
  - fieldId -> Signature (one-to-many)
- **Signature**: id, created, recipientId, fieldId, signatureImageAsBase64, typedSignature
  - recipientId -> Recipient (many-to-one)
  - fieldId -> Field (many-to-one)
- **DocumentAuditLog**: id, envelopeId, createdAt, type, data, name, email, userId, userAgent, ipAddress
  - envelopeId -> Envelope (many-to-one)

## Contracts
- Contract `trpc_api` [http] envelopes -> api clients (ENV-R01, ENV-R04, ENV-R07, RCP-R01)
  - idempotency: envelope mutations are transactional upserts; status transitions are guarded by row locks (NF01)
  - on_failure: na: synchronous request/response
- Contract `public_signing_portal` [http] recipients -> signing recipients (RCP-R02, RCP-R04, SGN-R01, SGN-R05)
  - idempotency: signing token is single-recipient; repeated submits after completion are rejected
  - on_failure: na: synchronous request/response
- Contract `completion_sealing` [job] signing -> audit -> envelopes (SGN-R08, SGN-R10, AUD-R01, ENV-R09)
  - idempotency: sealing is keyed by envelope id; reruns regenerate the same signed PDF + certificate deterministically
  - on_failure: sealing job retries; envelope stays completed until sealed artifact exists
- Contract `reminder_scheduler` [job] recipients -> email delivery service (RCP-R06, RCP-R08)
  - idempotency: nextReminderAt gates each send; reminderCount increments per attempt
  - on_failure: failed send leaves nextReminderAt unchanged so the next tick retries
- Contract `audit_append` [event] envelopes -> audit (AUD-R01, AUD-R02, AUD-R05)
  - idempotency: one audit row per domain event inside the same transaction as the mutation
  - on_failure: audit write failure rolls back the mutation; no unaudited state changes

---
Gate status: OK
