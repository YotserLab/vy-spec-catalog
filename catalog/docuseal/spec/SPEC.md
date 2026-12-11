# Spec (generated; do not edit)

**For teams needing legally binding e-signatures, DocuSeal turns PDFs into reusable templates, routes them to ordered signing parties and delivers signed copies with an audit trail.**  (size M)

**Users:** sender: Account member who builds templates, sends submissions and tracks their progress; signer: External submitter who receives a signing request, fills assigned fields and signs; viewer: CC'd party that can watch the document but fills no fields; api_client: Programmatic consumer creating submissions and receiving webhooks

**Scope:** PDF templates with field areas assigned to named signing-party roles; Submission creation from UI, emails, API or shared links with role matching; Sequential or parallel signing order with optional role order groups; Per-field validation, formulas, conditional fields and required-field enforcement; Expiration, decline, archive and delegation of submissions and submitters; Completion pipeline generating result PDFs, combined documents and audit trails; Outgoing webhooks with HMAC signatures, retries and event deduplication; Email/SMS/2FA verification events recorded per submitter

**Out of scope:** User/account administration, teams, roles and billing; Document editor UI internals and PDF field detection heuristics; Electronic seal / signature-certificate cryptography details; Inbound email processing and bounce/complaint handling internals; Multi-tenant SaaS infrastructure and licensing

## templates (TPL) - Reusable PDF templates define document pages, field areas and named signing-party roles used to spawn submissions.
- **Template**: id, account_id, author_id, folder_id, name, slug, source, external_id, shared_link, fields, schema, submitters, preferences, archived_at, created_at, updated_at
- **TemplateField**: uuid, submitter_uuid, name, type, required, readonly, default_value, preferences, conditions, areas, options, validation
- **TemplateSubmitterRole**: uuid, name, order, is_requester, is_viewer-implicit
- **TemplateFolder**: id, account_id, name, parent_folder_id, archived_at
- **TemplateDocument**: attachment_uuid, filename, preview_images
- States Template: active -> archived
- States TemplateFolder: active -> archived
- `TPL-R01` A template stores its JSON field definitions (fields), document-page composition (schema) and signing-party role definitions (submitters) serialized on the record; each role and each field carries a stable uuid.
- `TPL-R02` A template gets a unique URL-safe slug (base58, 14 chars) used to build the public shared form link.
- `TPL-R03` Each template role may carry a numeric "order"; roles sharing the same order value form one signing group.
- `TPL-R04` A role with no fields assigned acts as a viewer (CC recipient) in submissions spawned from the template.
- `TPL-R05` When the shared_link flag is on, anyone reaching the template's start-form URL creates a new submission in "link" source mode; templates may additionally require 2FA email verification for shared-link signing.
- `TPL-R06` A field may declare conditional "conditions" (AND/OR chains over other field values) that decide whether the field is rendered at all on the signing form and in generated documents.
- `TPL-R07` Field types signature, image, initials, file, payment, verification and kba never carry default values; stamp, heading and strikethrough are non-editable.
- `TPL-R08` Archiving a template sets archived_at and blocks new submissions and shared-link access without deleting the record or past submissions.
- `TPL-R09` Template preferences define a default submission expiry (fixed date or a duration like 1 day/week/month) applied to submissions that do not specify expire_at.
- `TPL-R10` A role marked is_requester designates the submitter who started the flow (e.g. shared-link self-service) rather than an email-invited party.
- `TPL-R11` Fields may be duplicated per role on multi-document submissions; role merge keys keep area positions in sync when one signer fills several roles.
- `TPL-R12` Cloning a template copies schema, fields and roles under a new record without copying past submissions.

**Stories:**
- `TPL-UC01` [P1] Sender builds a template once with roles and field areas so every new signing request reuses it. (TPL-R01, TPL-R02, TPL-R03)
  - Given a PDF uploaded, when the sender places a signature field on page 1 assigned to role 'Client', then the template stores the field uuid, area coordinates and role uuid for reuse
- `TPL-UC02` [P1] Sender enables a shared link so visitors self-serve a submission. (TPL-R05, TPL-R10)
  - Given shared_link on, when a visitor opens the start-form URL, then a submission is created in link source and the visitor becomes the requester submitter
- `TPL-UC03` [P2] Sender retires a template without losing signed history. (TPL-R08)
  - Given an archived template, when the sender opens it, then no new submission can be created and the record is excluded from default listings
- `TPL-UC04` [P2] Sender marks a role as viewer so a manager is CC'd without fields. (TPL-R04)
  - Given a role with no fields, when a submission is created, then that party is stored as is_viewer and is skipped for completion requirements

## submissions (SUB) - A submission instantiates a template for concrete parties, drives invite ordering and tracks pending/completed/expired lifecycle.
- **Submission**: id, account_id, template_id, created_by_user_id, slug, source, submitters_order, expire_at, archived_at, completed_at, template_fields, template_schema, template_submitters, variables, preferences, created_at, updated_at
- **Submitter**: id, submission_id, account_id, uuid, slug, name, email, phone, external_id, values, preferences, sent_at, opened_at, completed_at, declined_at, is_viewer-implicit, created_at, updated_at
- **SubmissionSnapshot**: template_fields, template_schema, template_submitters, variables_schema
- States Submission: pending -> completed | expired | declined | archived
- States Submitter: awaiting -> sent -> opened -> completed | declined
- `SUB-R01` Creating a submission snapshots the template's fields, schema, submitter roles and variables_schema onto the submission record so later template edits do not alter in-flight submissions.
- `SUB-R02` Each submission has a unique slug used for dashboard URLs and its source is one of invite, bulk, api, embed, mcp, link or self.
- `SUB-R03` Submitters are matched to template roles first by explicit uuid, then by case-insensitive role name, then by index; unmatched roles are left pending with a generated name from the role.
- `SUB-R04` submitters_order defaults to random; preserved means parties are invited strictly one after another, while explicit role order values group parties so the whole group must finish before the next group is invited.
- `SUB-R05` At creation, sent_at is stamped only on parties who must be invited now: all submitters for random order, or only the first-order group / first non-viewer submitter for preserved order, and only when the party has an email and send_email is not disabled.
- `SUB-R06` expire_at defaults to the template's default_expire_at (fixed date or configured duration) and a scheduled expiry job is enqueued for that exact timestamp.
- `SUB-R07` The expiry job only emits submission.expired when the submission is still pending, not archived, its template is not archived, no submitter declined, and the stored expire_at still equals the timestamp the job was scheduled with.
- `SUB-R08` completed_at is written atomically (single update) to the maximum submitter completed_at only when no non-viewer submitter remains incomplete; viewer parties never block completion.
- `SUB-R09` A submission is declined when any non-viewer submitter declines; the submission stays listable but is treated as closed for signing.
- `SUB-R10` Archiving sets archived_at, removes the submission from default listings and may trigger the submission.archived webhook.
- `SUB-R11` Inviting multiple roles to one signer (roles array > 1) merges the roles into a single submitter whose uuid is a deterministic UUIDv5 over the sorted role uuids; fields of merged roles all land on that signer.
- `SUB-R12` mark_as_sent flows (e.g. created from an email list) stamp sent_at on all created submitters without sending invitations.
- `SUB-R13` A submission created via bulk/batch keeps an individual record per recipient email; email addresses are normalized (lowercased, common typo-domain fixes like @gmail -> @gmail.com) before assignment.
- `SUB-R14` Submitters may be re-ordered or pinned to a role's template order index when the party list does not match the template exactly.
- `SUB-R15` Delegation (delegate_form) transfers a submitter's pending fields to another party without creating a new submission.

**Stories:**
- `SUB-UC01` [P1] Sender sends one submission to several parties in a strict signing order. (SUB-R04, SUB-R05)
  - Given submitters_order preserved with roles A then B, when the submission is created, then only A receives the invite and B is invited after A completes
- `SUB-UC02` [P1] API client creates a submission from the template with an expiry. (SUB-R01, SUB-R02, SUB-R06, SUB-R07)
  - Given a template and two roles, when the API creates a submission with expire_at in 3 days, then the submission snapshots template fields and an expiry job is scheduled for that timestamp
- `SUB-UC03` [P1] Last signer completes and the submission is marked completed. (SUB-R08)
  - Given two pending signers and one viewer, when the second signer submits, then submission.completed_at equals that signer's completed_at even though the viewer never finished
- `SUB-UC04` [P2] Sender archives a finished submission. (SUB-R10)
  - Given a completed submission, when archived, then it leaves default listings and the archived webhook fires if configured
- `SUB-UC05` [P2] Sender merges two roles into one signer for a joint-party contract. (SUB-R11)
  - Given roles 'Buyer 1' and 'Buyer 2' assigned to the same email with roles [buyer1, buyer2], when created, then one submitter exists whose uuid is UUIDv5 of both role uuids and it owns both roles' fields

## signing (SGN) - The signing form collects field values per submitter, enforces required/read-only rules, runs formulas and drives completion side effects.
- **SubmitterValues**: field_uuid -> value map stored on Submitter.values
- **CompletionContext**: submitter_id, is_last, ip, user_agent, timezone
- **VerificationSession**: method, 2fa_email/2fa_sms, phone_verified, email_verified
- **FormulaField**: field_uuid, formula expression evaluated against sibling values
- States SubmitterValues: empty -> partial -> complete
- States VerificationSession: unverified -> verified | failed
- `SGN-R01` Field values are stored keyed by field uuid on the submitter's values map; submitting a value for a field assigned to another role is rejected.
- `SGN-R02` Submitting values records a start_form event once per submitter and enqueues the form.started webhook; later submissions reuse the existing event.
- `SGN-R03` Read-only fields cannot be overwritten by the signer; their default_value is applied at completion.
- `SGN-R04` On completion the submitter's completed_at is stamped with the request ip, user_agent and timezone, and a CompletedSubmitter record captures is_first, sms_count and verification_method.
- `SGN-R05` Checkbox values must be boolean; radio/select values must match declared options; required non-empty fields must be present at completion or the submission is refused.
- `SGN-R06` Conditional fields whose conditions evaluate false have their values stripped before completion and their areas removed from generated documents.
- `SGN-R07` Formula fields are evaluated at completion against the merged values of all submitters; results are stored on the completing submitter.
- `SGN-R08` A pending invite created via invite_via_field_uuid (email or phone field) auto-adds a new submitter on completion, assigns the referenced role and flips submitters_order to preserved so the invitee signs next.
- `SGN-R09` Declining stores declined_at with a required reason, blocks further value submission and is reported via the decline_form event and form.declined webhook.
- `SGN-R10` A submitter with an outstanding required invite (invite_by_uuid not yet fulfilled) cannot complete until the invitee exists.
- `SGN-R11` Delegation (delegate_form) rewrites the submitter's email/phone and metadata to the delegate, preserving field progress already made.
- `SGN-R12` Completion side effects run in a background job: result PDF per submitter, combined document and audit trail when the account enables them, then completed emails/BCCs and next-party invitations in preserved order.
- `SGN-R13` In preserved order the next group of submitters (by order value, or the next non-viewer party) is invited only after the current group fully completed; viewers adjacent to the next group are notified too.
- `SGN-R14` The completion email with signed documents goes to the submission owner and configured BCC recipients (cap of 14 in multitenant) unless per-template or submission preferences disable it.
- `SGN-R15` Documents copy email sends the signed files to all submitters who did not opt out (send_email false), either as one message or as BCC per recipient depending on account config.

**Stories:**
- `SGN-UC01` [P1] Signer fills required fields and completes the form. (SGN-R01, SGN-R02, SGN-R04, SGN-R05)
  - Given a pending submitter with a required signature field, when they submit all required values, then completed_at is stamped with ip/ua/timezone and the result PDF job is queued
- `SGN-UC02` [P1] Signer declines with a reason. (SGN-R09)
  - Given a pending submitter, when they decline with reason 'wrong amount', then declined_at is set, a decline_form event stores the reason and form.declined webhook fires
- `SGN-UC03` [P1] Sequential signing notifies the next party only after the current group completes. (SGN-R13)
  - Given order groups [1] then [2], when the order-1 submitter completes, then order-2 submitters receive invites and order-1 keeps its completed state
- `SGN-UC04` [P2] A field value contains the invitee email for a later party. (SGN-R08)
  - Given role 'Manager' invited via field uuid, when the first signer completes with manager@x.com in that field, then a new submitter is created for that email and the order becomes preserved
- `SGN-UC05` [P2] Conditional section hidden because a checkbox is off. (SGN-R06)
  - Given a field shown only when checkbox A is true, when A is false at completion, then that field's value is stripped and it does not appear on the generated PDF

## audit (AUD) - Every delivery, view, verification and form event is recorded per submitter, producing a downloadable audit trail and document fingerprints.
- **SubmissionEvent**: id, submission_id, submitter_id, event_type, data, ip, ua, event_timestamp, created_at
- **CompletedSubmitter**: submitter_id, submission_id, is_first, sms_count, verification_method, completed_at
- **CompletedDocument**: submitter_id, sha256, file fingerprint
- **AuditTrailPDF**: combined signed document with event log attachment
- **SearchEntry**: record_type, record_id, account_id, tsvector for fulltext search
- States SubmissionEvent: created -> recorded
- States AuditTrailPDF: pending -> generated
- `AUD-R01` The event catalog enumerates 25 types covering email delivery (send/bounce/complaint/open/click), SMS and 2FA sends, phone/email verification, verification and KBA start/complete/fail, and form lifecycle (view/start/complete/decline/delegate/invite_party/api_complete).
- `AUD-R02` Each event stores free-form data (e.g. decline reason, verification method, SMS segment count), the client ip and user agent, and an event_timestamp separate from created_at.
- `AUD-R03` The first completed submitter is flagged is_first on its CompletedSubmitter record; the flag is unique per submission.
- `AUD-R04` CompletedSubmitter aggregates sms_count from send_sms/send_2fa_sms events (data.segments summed) and exposes verification_method ('kba' or the method recorded on the complete_verification event).
- `AUD-R05` Result documents produced for a submitter are fingerprinted (sha256) and deduplicated into CompletedDocument so identical outputs are stored once per submitter.
- `AUD-R06` The audit-trail PDF is generated once per submission when the last non-viewer submitter completes, via a background job.
- `AUD-R07` Regenerating documents deletes existing per-submitter result attachments and rebuilds them in completed_at order, then rebuilds the combined document if present.
- `AUD-R08` Events are per-submitter and ordered by timestamp; the API serialization exposes only whitelisted attributes per event type (e.g. decline_form exposes only its reason).
- `AUD-R09` view/open events are deduplicated: opening the form again does not duplicate start_form, and only the first view triggers form.viewed.
- `AUD-R10` When the submitter or submission is deleted, personally identifying event data is anonymized (email events hashed) rather than erased wholesale, keeping the audit integrity.

**Stories:**
- `AUD-UC01` [P1] Sender downloads an audit trail proving who signed, when and how they were verified. (AUD-R01, AUD-R02, AUD-R06)
  - Given a completed submission, when the sender opens the audit trail, then it lists all submission events with timestamps, ip and verification details per signer
- `AUD-UC02` [P1] Sender verifies a signer's identity verification method after completion. (AUD-R04)
  - Given a submitter who passed SMS 2FA, when completion is processed, then CompletedSubmitter.verification_method is 'sms' and sms_count reflects all sent segments
- `AUD-UC03` [P2] A regenerated document produces a new CompletedDocument fingerprint. (AUD-R05, AUD-R07)
  - Given an admin regenerates documents, when the job finishes, then CompletedDocument rows exist per sha256 without duplicates

## webhooks (WHK) - Account-level webhook endpoints receive signed JSON events for form, submission and template lifecycle changes with retries and deduplication.
- **WebhookUrl**: id, account_id, url, secret, hmac_secret, sha1, events, created_at, updated_at
- **WebhookEvent**: id, webhook_url_id, uuid, event_type, status, response_code, response_body, attempts, created_at
- **WebhookPayload**: event_type, timestamp, data per record serializer
- States WebhookUrl: active -> deleted
- States WebhookEvent: queued -> sent | failed (after max attempts)
- `WHK-R01` The event catalog is fixed: form.viewed, form.started, form.completed, form.declined, submission.created, submission.completed, submission.expired, submission.archived, template.created, template.updated, template.archived; a webhook subscribes to a subset.
- `WHK-R02` url, secret and hmac_secret are encrypted at rest; sha1(url) is stored for quick lookup.
- `WHK-R03` Signing secrets are generated as 'whsec_' + base64(24 random bytes); the signature header is "timestamp.HMAC-SHA256(secret, timestamp.body)" verifiable within a 5-minute tolerance and compared with secure_compare.
- `WHK-R04` Each dispatch generates a UUIDv7 event_uuid shared by all attempts to the same webhook_url; the pair (webhook_url_id, uuid) is unique, making retries idempotent.
- `WHK-R05` Delivery is attempted synchronously by a dedicated job per event type; on missing response or HTTP status >= 400 the job reschedules with backoff 2^attempt minutes, up to 12 attempts.
- `WHK-R06` submission.completed is enqueued only for the last completing submitter (is_last), while form.completed fires for every completed signer.
- `WHK-R07` submission.expired is emitted only when the scheduled expiry job revalidates that the submission is still pending, unarchived, undeclined and its expire_at matches the scheduled timestamp.
- `WHK-R08` Payloads are serialized per record type: submitter payloads include values, documents, audit info and decline_reason; submission payloads include status derived from its submitters.
- `WHK-R09` form.started fires once per submitter (first value submission), not on every form open.
- `WHK-R10` In non-multitenant mode, webhooks configured on linked accounts may serve submissions of the linked account when the primary account has no matching endpoints.
- `WHK-R11` A test webhook job exists to verify an endpoint before enabling it for real events.

**Stories:**
- `WHK-UC01` [P1] API client registers an endpoint for submission.completed and verifies signatures. (WHK-R01, WHK-R03, WHK-R04)
  - Given a webhook_url subscribed to submission.completed, when a submission finishes, then a POST is sent with a X-Docuseal-Signature header verifiable via timestamp.body HMAC
- `WHK-UC02` [P1] Endpoint temporarily down causes retries with exponential backoff. (WHK-R05)
  - Given a 503 response, when delivery fails, then the job reschedules in 2^attempt minutes and stops after 12 attempts recording last_status
- `WHK-UC03` [P2] Retried delivery is not double-processed by the receiver. (WHK-R04)
  - Given the same event_uuid retried twice, when the receiver deduplicates on uuid, then the second delivery is a no-op

## Non-functional
- `NF01` Webhook endpoints are retried up to 12 attempts with exponential backoff of 2^attempt minutes; delivery is only attempted again when the response is missing or has HTTP status >= 400.
- `NF02` Signed result documents, combined PDFs and audit trails are generated asynchronously by background jobs so form completion never blocks on PDF rendering.
- `NF03` Webhook payload integrity is verifiable via an HMAC-SHA256 signature over "timestamp.body" with a 5-minute timestamp tolerance.
- `NF04` A single submission completing all parties produces exactly one submission.completed webhook per configured endpoint and one form.completed per completed signer.
- `NF05` Sensitive webhook secrets and endpoint URLs are stored encrypted at rest.

## Constraints
- **team**: na: upstream open-source project (docusealco/docuseal); no single delivery team
- **deadline**: na: upstream open-source project; no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; operators fund their own infra
- **infra_allowed**: ['ruby on rails runtime', 'postgresql database', 'redis for sidekiq queues and cache', 'docker / docker-compose deployment']
- **infra_forbidden**: []

## Technical plan
- **backend**: Ruby on Rails monolith (app/) with service objects; PostgreSQL via ActiveRecord
- **database**: PostgreSQL
- **jobs**: Sidekiq + Redis for async completion, PDF merge and webhook delivery (NF02)
- **pdf**: Server-side PDF composition: result PDFs, combined documents and audit trail attachment
- **frontend**: Rails views plus bundled JS for the signing portal (out of spec scope)
- `D01` Rails monolith with Sidekiq background jobs for completion and webhook work
  - because: Form completion must never block on PDF rendering; jobs give retries and backoff for free (NF02)
  - rejected: Synchronous PDF generation inside the signing request
  - accepted_loss: Completed submissions briefly lack final artifacts until jobs finish
  - revisit_when: Job latency becomes user-visible in the signing portal
- `D02` Snapshot template fields, schema, submitters and variables onto the submission at creation
  - because: Templates can change after send; signers must see the exact document they were invited to (SUB rules)
  - rejected: Live join to template tables at signing time
  - accepted_loss: Template fixes after send require resending or manual repair
  - revisit_when: Amend-in-place flows become a product requirement
- `D03` Outgoing webhooks signed with HMAC-SHA256 over timestamp.body, retried up to 12 times with exponential backoff
  - because: External consumers need replay-safe, verifiable delivery; backoff rides out receiver outages (NF01, NF03)
  - rejected: At-least-once fire-and-forget POSTs without signatures or dedup
  - accepted_loss: Receivers must dedupe on event uuid and tolerate out-of-order delivery
  - revisit_when: A queue-backed delivery guarantee (e.g. ordered per-account) is required
- `D04` Submitters authenticate via single-use slug links; no accounts for signers
  - because: Signing parties are external; slugs keep onboarding frictionless while tokens still scope access
  - rejected: Mandatory signer accounts and passwords
  - accepted_loss: Link leakage equals access; mitigated by expiration and per-submitter scoping
  - revisit_when: Enterprise customers require SSO-bound signer identity

## Data model
- **Template**: id, account_id, author_id, folder_id, name, slug, source, external_id, shared_link, fields, schema, submitters, preferences, archived_at, created_at, updated_at
  - folder_id -> TemplateFolder (many-to-one)
  - template_id -> Submission (one-to-many)
  - template_id -> TemplateDocument (one-to-many)
- **TemplateField**: uuid, submitter_uuid, name, type, required, readonly, default_value, preferences, conditions, areas, options, validation
  - submitter_uuid -> TemplateSubmitterRole (many-to-one)
- **TemplateSubmitterRole**: uuid, name, order, is_requester, is_viewer-implicit
  - submitter_uuid -> TemplateField (one-to-many)
- **TemplateFolder**: id, account_id, name, parent_folder_id, archived_at
  - parent_folder_id -> TemplateFolder (many-to-one)
  - parent_folder_id -> TemplateFolder (one-to-many)
  - folder_id -> Template (one-to-many)
- **TemplateDocument**: attachment_uuid, filename, preview_images
- **Submission**: id, account_id, template_id, created_by_user_id, slug, source, submitters_order, expire_at, archived_at, completed_at, template_fields, template_schema, template_submitters, variables, preferences, created_at, updated_at
  - template_id -> Template (many-to-one)
  - submission_id -> Submitter (one-to-many)
  - submission_id -> SubmissionEvent (one-to-many)
  - submission_id -> SubmissionSnapshot (one-to-one)
- **Submitter**: id, submission_id, account_id, uuid, slug, name, email, phone, external_id, values, preferences, sent_at, opened_at, completed_at, declined_at, is_viewer-implicit, created_at, updated_at
  - submission_id -> Submission (many-to-one)
  - submitter_id -> SubmissionEvent (one-to-many)
  - submitter_id -> CompletedSubmitter (one-to-one)
  - submitter_id -> CompletedDocument (one-to-one)
  - values -> SubmitterValues (one-to-one)
  - submitter_id -> VerificationSession (one-to-one)
- **SubmissionSnapshot**: template_fields, template_schema, template_submitters, variables_schema
  - submission_id -> Submission (many-to-one)
- **SubmitterValues**: field_uuid -> value map stored on Submitter.values
- **CompletionContext**: submitter_id, is_last, ip, user_agent, timezone
- **VerificationSession**: method, 2fa_email/2fa_sms, phone_verified, email_verified
- **FormulaField**: field_uuid, formula expression evaluated against sibling values
- **SubmissionEvent**: id, submission_id, submitter_id, event_type, data, ip, ua, event_timestamp, created_at
  - submission_id -> Submission (many-to-one)
  - submitter_id -> Submitter (many-to-one)
- **CompletedSubmitter**: submitter_id, submission_id, is_first, sms_count, verification_method, completed_at
  - submission_id -> Submission (many-to-one)
  - submitter_id -> Submitter (many-to-one)
- **CompletedDocument**: submitter_id, sha256, file fingerprint
  - submitter_id -> Submitter (many-to-one)
- **AuditTrailPDF**: combined signed document with event log attachment
- **SearchEntry**: record_type, record_id, account_id, tsvector for fulltext search
- **WebhookUrl**: id, account_id, url, secret, hmac_secret, sha1, events, created_at, updated_at
  - webhook_url_id -> WebhookEvent (one-to-many)
- **WebhookEvent**: id, webhook_url_id, uuid, event_type, status, response_code, response_body, attempts, created_at
  - webhook_url_id -> WebhookUrl (many-to-one)
- **WebhookPayload**: event_type, timestamp, data per record serializer

## Contracts
- Contract `public_api` [http] submissions -> api clients (SUB-R01, SUB-R04, SUB-R10)
  - idempotency: API-created submissions carry external_id for client-side dedup; slug links are single-use
  - on_failure: na: synchronous request/response
- Contract `signing_portal` [http] signing -> signers (SGN-R01, SGN-R05, SGN-R09, SGN-R12)
  - idempotency: field values upsert by field_uuid; completion is guarded so last submitter triggers once
  - on_failure: na: synchronous request/response
- Contract `completion_pipeline` [job] signing -> audit -> submissions (SGN-R10, SGN-R13, AUD-R01, SUB-R14)
  - idempotency: result PDFs and audit trails regenerate deterministically from stored values; reruns overwrite artifacts
  - on_failure: job retries; submission.completed webhook fires only after artifacts exist
- Contract `webhook_delivery` [job] webhooks -> webhook endpoints (WHK-R01, WHK-R04, WHK-R07, WHK-R10)
  - idempotency: WebhookEvent dedupes on uuid; receivers verify HMAC over timestamp.body (NF03)
  - on_failure: up to 12 exponential-backoff attempts (2^attempt minutes) then marked failed (NF01)
- Contract `audit_event_capture` [event] signing -> audit (AUD-R01, AUD-R04, AUD-R08)
  - idempotency: one SubmissionEvent row per domain event with ip/ua; feeds SearchEntry indexing
  - on_failure: event write is part of the domain transaction; failure aborts the action

---
Gate status: OK
