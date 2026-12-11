# Spec (generated; do not edit)

**Freedom of Information request platform where citizens file requests to public authorities by email, track responses and keep a public archive of correspondence.**  (size M)

**Users:** requester: Person (registered user or anonymous visitor) who creates FOI requests, sends follow-ups and annotates requests; admin: Site administrator who manages authorities, users, spam and flagged requests

**Scope:** info request lifecycle: creation validation, rate limits, described and computed states, status transitions and event timeline; incoming email handling: request routing, response gatekeepers, spam checks, rejection actions and the holding pen; authorities (public bodies): validation, requestability rules, tags, versioning and change requests; user accounts: roles, email confirmation, usage limits, suspension/closure and two-factor authentication; correspondence: follow-up messages, internal review, batch requests and request events; request annotations (comments) with rate limits, reporting and visibility

**Out of scope:** payment or subscription flows (Alaveteli Pro is treated as a role, not billing); frontend screen layouts and email template rendering details; search engine (Xapian) internals and indexing implementation; projects workspace feature beyond request-level rules; external integrations beyond inbound/outbound email

## requests (FRQ) - Freedom of Information requests - creation rules, lifecycle states, computed status, transitions, rate limits and visibility.
- **InfoRequest**: id, title, user_id, public_body_id, described_state, awaiting_description, prominence, external_url, allow_new_responses_from, handle_rejected_responses, comments_allowed, idhash, date_response_required_by, date_very_overdue_after, public_token
- **InfoRequestEvent**: id, info_request_id, event_type, created_at, described_state, calculated_state
- States InfoRequest: waiting_response -> waiting_clarification | waiting_response_overdue | waiting_response_very_overdue | gone_postal | internal_review | successful | partially_successful | not_held | rejected | user_withdrawn | requires_admin | error_message | attention_requested | vexatious | not_foi | waiting_classification
- `FRQ-R01` A request title is required, must contain at least one letter and be at least 3 characters on creation.
- `FRQ-R02` On creation the title must use mixed capitals, start with a number, or be an acronym of at most 6 characters.
- `FRQ-R03` Titles that are only generic phrases like "FOI request" are rejected.
- `FRQ-R04` Every request must target an authority (public body); anonymous visitors may create requests without an account.
- `FRQ-R05` A request is either internal (linked to a user, no external fields) or external (external_url set, added via API); both cannot be mixed.
- `FRQ-R06` Creation is rate limited per user per day and by short-window creation rates; suspended users are blocked and admins/pro admins are exempt.
- `FRQ-R07` Described states are a fixed set (waiting_response, waiting_clarification, gone_postal, not_held, rejected, successful, partially_successful, internal_review, error_message, requires_admin, user_withdrawn, attention_requested, vexatious, not_foi); themes may add custom states.
- `FRQ-R08` Computed status adds waiting_classification when awaiting_description is set, and derives overdue and very_overdue from the response deadline dates while in waiting_response.
- `FRQ-R09` not_held, partially_successful, successful and rejected are terminal states a request cannot transition out of.
- `FRQ-R10` vexatious and not_foi can only be set by administrators and requests in those states offer no transitions to regular users.
- `FRQ-R11` requires_admin and user_withdrawn transitions are only offered to the owning user when they explicitly ask to update the status.
- `FRQ-R12` Every status change appends an InfoRequestEvent recording old and new described state; calculated states are back-filled onto response events.
- `FRQ-R13` Entering requires_admin, error_message or attention_requested notifies administrators by email.
- `FRQ-R14` Requests have a prominence flag (normal, hidden, embargoed, backpage); hidden and embargoed requests are excluded from public listings, and a public_token grants access to otherwise unlisted requests.
- `FRQ-R15` comments_allowed controls whether visitors may annotate a request; the flag is stored per request.

**Stories:**
- `FRQ-UC01` [P1] Visitor files an FOI request to an authority (FRQ-R01, FRQ-R04, FRQ-R06)
  - Given a valid authority and a descriptive mixed-case title, when a visitor submits the request, then an InfoRequest is created and a request email is queued to the authority
  - Given a title in all lowercase letters, when submitted, then validation fails asking for mixed capitals
  - Given a user who exceeded the daily request limit, when they try to create another request, then creation is refused
- `FRQ-UC02` [P1] Requester tracks and updates request status (FRQ-R07, FRQ-R08, FRQ-R09, FRQ-R11, FRQ-R12)
  - Given a request in waiting_response past its deadline, when viewed, then the computed status shows overdue or very overdue
  - Given a completed request, when the owner opens status options, then only terminal outcomes are offered and no further transitions exist
  - Given a request awaiting description, when viewed, then status shows waiting_classification until the owner describes it
- `FRQ-UC03` [P2] Admin marks a request as vexatious or not FOI (FRQ-R10)
  - Given a request flagged by admins, when an admin sets vexatious, then the state is saved and no status transitions are offered to regular users

## responses (RSP) - Inbound email handling - routing replies to requests, response gatekeepers, spam checks, rejection actions and the holding pen.
- **IncomingMessage**: id, info_request_id, subject, from_email, body, created_at
- **RawEmail**: id, body, headers
- **InfoRequest**: allow_new_responses_from, handle_rejected_responses, rejected_incoming_count
- `RSP-R01` Inbound email is routed to a request by matching the recipient address (request id plus idhash) and by subject heuristics; unmatched mail goes to the holding pen request.
- `RSP-R02` A dedicated holding pen request stores unroutable incoming mail for administrator triage.
- `RSP-R03` Each request has an allow_new_responses_from policy of anybody, authority_only or nobody controlling which senders may post responses.
- `RSP-R04` Under authority_only, a response is accepted only when the sender domain matches the authority email domain or a domain that already replied to the request.
- `RSP-R05` Replies are rejected when the request policy is nobody, regardless of sender.
- `RSP-R06` When a spam-scanning header score exceeds the configured threshold, the message is rejected; the action only applies when spam check is configured.
- `RSP-R07` Each request stores a handle_rejected_responses action - bounce, holding_pen, blackhole or discard - defaulting to bounce.
- `RSP-R08` A bounce is never sent when the sender is missing, equals the request reply address, or the request is external, preventing mail loops and spoofing.
- `RSP-R09` An accepted response creates an IncomingMessage linked to the request, appends a response event and may set awaiting_description so the requester classifies it.
- `RSP-R10` Rejected responses that are routed to the holding pen are re-delivered there with a recorded rejection reason.
- `RSP-R11` Attachments in incoming email are extracted and stored as request attachments; sensitive content can be masked before public display.
- `RSP-R12` Response bodies are parsed for quoted text and refusal advice detection to aid classification.

**Stories:**
- `RSP-UC01` [P1] Authority replies by email and reply appears on the request (RSP-R01, RSP-R09)
  - Given a request with a known reply address, when the authority emails a response, then an IncomingMessage is created and a response event is appended
  - Given an email to an unknown request address, when it arrives, then it is stored in the holding pen for admin review
- `RSP-UC02` [P1] Request restricts who can post responses (RSP-R03, RSP-R04, RSP-R05)
  - Given a request set to authority_only, when a third-party domain replies, then the response is rejected per the configured rejection action
  - Given a request set to nobody, when anyone replies, then the response is always rejected
- `RSP-UC03` [P2] Spam response is filtered (RSP-R06, RSP-R07)
  - Given a spam score above threshold, when a response arrives, then it is rejected and handled according to the request rejection action

## authorities (AUT) - Public bodies (authorities) - the organizations FOI requests are sent to, their validation, requestability rules, tags and versioned editing.
- **PublicBody**: id, name, short_name, url_name, request_email, home_page, publication_scheme, disclosure_log, version, last_edit_editor, last_edit_comment
- **PublicBodyChangeRequest**: id, public_body_id, proposed_changes
- `AUT-R01` Authority name, url_name and short_name are required and unique; name and url_name must be present.
- `AUT-R02` Every authority records the editor of its last change (last_edit_editor, max 255 chars) and may carry a change comment.
- `AUT-R03` An authority is requestable only when it has a request email, is not defunct and is not tagged not_apply; request_email must not be nil.
- `AUT-R04` Tags defunct, foi_no and not_apply exclude an authority from batch request authority pickers; the not_apply tag means FOI does not apply to the body.
- `AUT-R05` Authorities tagged with few public requests (threshold 5) get a not_many_public_requests marker affecting rankings.
- `AUT-R06` A special internal admin authority exists to host the holding pen and internal-only records.
- `AUT-R07` Authority edits are versioned; each saved change bumps version and records editor and comment, with public change requests proposing edits for review.
- `AUT-R08` Authorities expose metadata fields (home page, publication scheme, disclosure log) used to describe how they publish information.
- `AUT-R09` Counter caches track request counts (total, successful, not held, overdue, visible) per authority.
- `AUT-R10` An authority can be flagged eir_only when only environmental information regulations apply rather than FOI.

**Stories:**
- `AUT-UC01` [P1] Requester picks a requestable authority (AUT-R01, AUT-R03)
  - Given an authority with an email and no blocking tags, when listed, then it appears as requestable
  - Given a defunct authority, when the request form loads, then it is not offered for new requests
- `AUT-UC02` [P2] Admin edits an authority with audit trail (AUT-R02, AUT-R07)
  - Given an authority record, when an admin saves changes, then version increments and last_edit_editor and comment are recorded

## users (USR) - User accounts - registration data, roles, email confirmation, usage limits, suspension/closure and two-factor authentication.
- **User**: id, email, name, email_confirmed, receive_email_alerts, banned, closed, suspended, otp_counter, prominence
- **Role**: id, name, resource_type, resource_id
- States User: active -> suspended | banned | closed
- `USR-R01` Email and name are required; email must be unique case-insensitively and about_me is limited to 500 characters.
- `USR-R02` Email must be confirmed before the account reaches full prominence; unconfirmed users are relegated to a holding-page prominence.
- `USR-R03` Email alerts are only sent to users who are active, email-confirmed, subscribed and whose email has not bounced.
- `USR-R04` Roles are admin, pro, pro_admin, project_owner and project_contributor; pro roles exist only when the pro feature is enabled.
- `USR-R05` Role granting is restricted - admins can grant admin, pro_admin can grant pro/admin/pro_admin, and pro_admin requires the admin role.
- `USR-R06` Suspended users cannot create requests or comments; banned users are hidden and closed users cannot act; admins and pro admins have no usage limits.
- `USR-R07` Each user has daily limits on requests, comments and user messages; batch request creators are exempt from content limits.
- `USR-R08` Short-window creation rate limits apply per content type on top of daily limits.
- `USR-R09` Two-factor authentication supports TOTP and HOTP; enrolment uses a pending secret held in session until confirmed with a valid code.
- `USR-R10` HOTP uses a counter that increments per use and OTP attempts are rate limited to block brute force.
- `USR-R11` Users can be anonymised and erased; closed accounts anonymise personal data while preserving request history.
- `USR-R12` Login tokens and password reset links are single-purpose credentials with expiry.

**Stories:**
- `USR-UC01` [P1] New user registers and confirms email (USR-R01, USR-R02)
  - Given a unique email, when a user registers, then an account is created in unconfirmed state until the email link is used
  - Given an email already registered with different case, when registering, then it is rejected as taken
- `USR-UC02` [P1] User enables two-factor authentication (USR-R09, USR-R10)
  - Given a logged-in user, when they enrol TOTP and confirm with a valid code, then two-factor is enabled and a pending secret is cleared
  - Given repeated wrong OTP codes, when attempts exceed the limit, then further attempts are blocked
- `USR-UC03` [P2] Admin restricts an abusive account (USR-R05, USR-R06)
  - Given a user exceeding limits, when an admin suspends them, then they cannot create requests or comments until reinstated

## followups (FOL) - Correspondence - follow-up messages to authorities, internal review, batch requests to many authorities and the request event timeline.
- **OutgoingMessage**: id, info_request_id, message_type, what_doing, body, last_sent_at, from_name
- **InfoRequestBatch**: id, user_id, body, sent_at, embargo_duration
- States OutgoingMessage: draft -> ready -> sent
- `FOL-R01` Only the request owner (or a user authenticated as them) may send a follow-up; unauthenticated users are asked to log in or use a magic email link.
- `FOL-R02` A follow-up replying to an incoming message must reference a message belonging to the same request.
- `FOL-R03` Submitting a follow-up body identical to a previously sent one for the same request is rejected as a duplicate.
- `FOL-R04` Outgoing messages have a message_type of initial_request or followup and a what_doing of normal_sort, internal_review, external_review or new_information.
- `FOL-R05` Marking a follow-up as internal_review puts the request into internal_review state; the owner then sees an awaiting-internal-review status.
- `FOL-R06` Follow-up bodies are validated for mixed capitals, presence of a signature and template changes before sending.
- `FOL-R07` Follow-ups cannot be sent when the request policy allow_new_responses_from is nobody.
- `FOL-R08` Batch requests store one body and a set of authorities; on send, one InfoRequest is created per requestable authority and unrequestable ones are reported.
- `FOL-R09` Every sent, followup, response, edit and status_update appends an InfoRequestEvent giving the request a complete ordered timeline.
- `FOL-R10` Request emails use a per-request reply address encoding id and idhash so inbound replies route back automatically.
- `FOL-R11` Requests that are embargoed via their batch are hidden until the embargo duration passes.

**Stories:**
- `FOL-UC01` [P1] Requester sends a follow-up chasing a response (FOL-R01, FOL-R03, FOL-R06, FOL-R07)
  - Given an owned request awaiting response, when the owner sends a follow-up, then an OutgoingMessage is created, emailed and a followup_sent event is logged
  - Given the same body was already sent, when submitted again, then it is rejected as duplicate
  - Given the request policy is nobody, when a follow-up is attempted, then sending is blocked
- `FOL-UC02` [P1] Requester sends the same FOI request to many authorities (FOL-R08)
  - Given a batch with several requestable authorities, when sent, then one request per authority is created and the batch is marked sent
  - Given some authorities are not requestable, when the batch is sent, then those are excluded and reported to the user
- `FOL-UC03` [P2] Requester asks authority for internal review (FOL-R04, FOL-R05)
  - Given a response needing review, when the owner sends an internal_review follow-up, then the request state becomes internal_review

## comments (COM) - Request annotations - public comments on FOI requests with rate limits, reporting, hiding and visibility rules.
- **Comment**: id, info_request_id, user_id, body, embargo_duration, prominence
- `COM-R01` A comment body is required and must not duplicate an existing comment on the same request.
- `COM-R02` Comment creation is rate limited per user alongside request creation limits.
- `COM-R03` Comments on a request are only allowed while the request's comments_allowed flag is set.
- `COM-R04` Comments can carry an embargo duration; embargoed and hidden comments are excluded from public views until expiry or moderation.
- `COM-R05` Any user can report a comment with a reason; reports can lead an admin or moderator to hide the comment, and hiding is logged as an event.
- `COM-R06` Comment bodies are validated for mixed capitals like request titles.
- `COM-R07` Destroying a comment logs an event on the parent request preserving the timeline.

**Stories:**
- `COM-UC01` [P2] Visitor annotates a public request (COM-R01, COM-R03, COM-R04)
  - Given a public request with comments allowed, when a visitor posts a comment, then it appears on the request timeline
  - Given an embargoed comment, when listed publicly before expiry, then it is not shown
- `COM-UC02` [P3] Abusive comment is reported and hidden (COM-R05, COM-R07)
  - Given a reported comment, when a moderator hides it, then it is excluded from public view and the action is logged on the request

## Non-functional
- `NF01` All state and business data live in a single relational database (Rails/ActiveRecord).
- `NF02` Request status is derived from described_state plus dates, so display status is always recomputed and never stored redundantly.
- `NF03` Every meaningful action on a request appends an InfoRequestEvent row, giving an ordered timeline of sent, response, followup, edit and status_update events.
- `NF04` Incoming email is matched to requests by parsing the recipient address (request id + idhash) or by subject heuristics, with a dedicated holding pen for unroutable mail.
- `NF05` Personal data of closed or anonymised users is erasable per record; emails and bodies support redaction/masking.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mysociety/alaveteli at commit c5e958d9bb654e2a22279ad999401d96a9ca2cd4 on branch develop.
- `A02` Only core platform behavior is extracted; alaveteli_pro and project modules are covered only where they affect core rules (roles, request fields).
- `A03` Email sending/receiving transport (SMTP, IMAP, bounce handling) is treated as an external integration boundary.

## Constraints
- **team**: mySociety and the Alaveteli community; AGPL-3.0 license
- **deadline**: na: ongoing open-source civic technology project
- **budget_monthly**: na: open-source project
- **infra_allowed**: ['PostgreSQL relational database (Rails/ActiveRecord)', 'Rails application server', 'Sidekiq workers backed by Redis for background jobs', 'Xapian full-text search index', 'external inbound/outbound email transport (SMTP, IMAP, provider webhooks)']
- **infra_forbidden**: ['sharding request state across multiple databases', 'NoSQL store as the system of record for requests']

## Technical plan
- **language**: Ruby on Rails
- **backend**: Rails monolith with ActiveRecord models and service objects
- **database**: PostgreSQL as the single system of record (NF01)
- **jobs**: Sidekiq workers on Redis for outbound email and scheduled checks
- **search**: Xapian full-text index for requests and authorities
- **email**: inbound provider transport into RawEmail plus SMTP outbound with per-request reply addresses
- `D01` Email is the transport: requests and responses travel as messages to per-request reply addresses
  - because: public bodies are reachable only by email, so the whole correspondence model is built on routed addresses
  - rejected: per-authority web forms or API integrations
  - accepted_loss: inbound parsing, gatekeepers and spam handling become core complexity
  - revisit_when: authorities adopt structured APIs that can replace email delivery
- `D02` Request status is derived from described_state plus dates and never stored redundantly
  - because: NF02 keeps display status always consistent with the underlying fields
  - rejected: a persisted computed-status column updated by hand
  - accepted_loss: status must be recomputed on every read
  - revisit_when: status computation cost shows up in profiling on large request sets
- `D03` Every meaningful request action appends an InfoRequestEvent row
  - because: NF03 gives an ordered, auditable timeline of sent, response, follow-up, edit and status events
  - rejected: keeping only the latest state on the request
  - accepted_loss: extra rows per action and event-table growth
  - revisit_when: event volume needs archival or partitioning
- `D04` Outbound mail and scheduled work run on Sidekiq backed by Redis
  - because: mail sending must not block web requests and scheduled checks need retries
  - rejected: synchronous SMTP sends inside the request cycle
  - accepted_loss: a Redis/Sidekiq dependency for all outbound communication
  - revisit_when: delivery guarantees require a different queue backend

## Data model
- **InfoRequest**: id, title, user_id, public_body_id, described_state, awaiting_description, prominence, external_url, allow_new_responses_from, handle_rejected_responses, rejected_incoming_count, comments_allowed, idhash, date_response_required_by, date_very_overdue_after, public_token
  - public_body_id -> PublicBody (many-to-one)
  - user_id -> User (many-to-one)
  - info_request_id -> InfoRequestEvent (one-to-many)
  - info_request_id -> IncomingMessage (one-to-many)
  - info_request_id -> OutgoingMessage (one-to-many)
  - info_request_id -> Comment (one-to-many)
- **InfoRequestEvent**: id, info_request_id, event_type, created_at, described_state, calculated_state
  - info_request_id -> InfoRequest (many-to-one)
- **IncomingMessage**: id, info_request_id, subject, from_email, body, created_at
  - info_request_id -> InfoRequest (many-to-one)
- **RawEmail**: id, body, headers
- **PublicBody**: id, name, short_name, url_name, request_email, home_page, publication_scheme, disclosure_log, version, last_edit_editor, last_edit_comment
  - public_body_id -> PublicBodyChangeRequest (one-to-many)
  - public_body_id -> InfoRequest (one-to-many)
- **PublicBodyChangeRequest**: id, public_body_id, proposed_changes
  - public_body_id -> PublicBody (many-to-one)
- **OutgoingMessage**: id, info_request_id, message_type, what_doing, body, last_sent_at, from_name
  - info_request_id -> InfoRequest (many-to-one)
- **InfoRequestBatch**: id, user_id, body, sent_at, embargo_duration
  - user_id -> User (many-to-one)
- **User**: id, email, name, email_confirmed, receive_email_alerts, banned, closed, suspended, otp_counter, prominence
  - user_id -> InfoRequest (one-to-many)
  - user_id -> InfoRequestBatch (one-to-many)
  - user_id -> Comment (one-to-many)
- **Role**: id, name, resource_type, resource_id
- **Comment**: id, info_request_id, user_id, body, embargo_duration, prominence
  - info_request_id -> InfoRequest (many-to-one)
  - user_id -> User (many-to-one)

## Contracts
- Contract `inbound_email_processing` [queue] responses -> requests (RSP-R01, RSP-R02, RSP-R06, RSP-R09, RSP-R10, FRQ-R12)
  - idempotency: each RawEmail is processed once; an accepted response creates one IncomingMessage and appends one event
  - on_failure: unroutable or spam-flagged mail goes to the holding pen request for admin review instead of being lost
- Contract `followup_send` [job] followups -> requests -> smtp_outbound (FOL-R01, FOL-R03, FOL-R04, FOL-R07, FOL-R09, FOL-R10)
  - idempotency: an identical body for the same request is rejected, and last_sent_at updates only after a successful send
  - on_failure: a failed send leaves the follow-up unsent and the Sidekiq job retries; the request timeline is only appended on success
- Contract `batch_request_dispatch` [job] followups -> requests (FOL-R08, FOL-R09, FOL-R11, AUT-R03, AUT-R04)
  - idempotency: each authority in the batch gets exactly one request email per batch send
  - on_failure: authorities that fail validation are skipped while the rest of the batch still sends; the batch records what was sent
- Contract `comment_posting` [http] comments -> requests (COM-R01, COM-R02, COM-R03, COM-R04, COM-R07, FRQ-R15)
  - idempotency: duplicate comment bodies on the same request are rejected, keeping comments idempotent under retries

---
Gate status: OK
