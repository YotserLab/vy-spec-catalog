# Spec (generated; do not edit)

**Self-hosted newsletter platform where teams manage contacts and segments, send campaigns via configurable senders and track engagement.**  (size L)

**Users:** user: Registered user who belongs to groups and manages projects, contacts, campaigns, templates, senders and files within their permissions; admin: Instance administrator holding the administer_keila permission who manages groups, roles and instance settings; subscriber: Email recipient who subscribes via public forms, confirms double opt-in, receives campaigns and can unsubscribe via signed links; api_client: External system authenticating with a per-project API key to manage contacts and campaigns

**Scope:** user accounts, groups, roles, permissions, activation and password/email change token flows; per-project API keys and auth event audit log; projects with credit accounting for message delivery; contacts, custom data fields, segments, subscription forms, double opt-in, welcome emails and unsubscribe; campaigns CRUD, scheduling, delivery, cloning and public archive links; message rendering, sender adapters, rate limiting and transactional messages; open/click/bounce/complaint tracking and engagement statistics; templates with text/html/mjml/hybrid bodies and personalization assigns; file uploads through pluggable storage adapters

**Out of scope:** SMTP/API protocol internals of sender adapters and rendering engine details; billing and payment processing (credits are internal units, no payment gateway); JavaScript/LiveView client internals and CSS; database migration mechanics and Oban worker infrastructure details

## identity (IDT) - User accounts, group/role/permission model, activation and credential-change tokens, per-project API keys and auth event audit log.
- **User**: email, password_hash, given_name, family_name, locale, activated_at
- **Group**: name, parent
- **Role**: name, permissions, inherited
- **Permission**: name
- **Token**: scope, user_id, expires_at
- **ApiKey**: user_id, project_id, name
- **AuthEvent**: type, user_id, actor_id, ip, data
- States User: pending_activation -> active -> deleted
- `IDT-R01` Signup requires email, password and names; the account stays pending until activated via the emailed single-use token.
- `IDT-R02` Activation, email-change and password-reset flows use scoped tokens that are deleted when consumed.
- `IDT-R03` Users belong to groups; permissions are resolved through roles attached to group memberships with inheritance toward parent groups.
- `IDT-R04` The administer_keila permission gates instance-level administration separate from project permissions.
- `IDT-R05` API keys are created per user per project, named optionally, and authenticate API requests scoped to that project.
- `IDT-R06` Auth events of types such as signup, login, api key creation and deletion are recorded with user, actor, IP and data.
- `IDT-R07` Email change requires a token-verified confirmation before the new address takes effect.
- `IDT-R08` Groups form a hierarchy; permission checks walk inherited role permissions up the group tree.

**Stories:**
- `IDT-UC01` [P1] User signs up and activates the account (IDT-R01, IDT-R02)
  - Given signup data, when the activation email link is used, then the user becomes active and the token is consumed
  - Given an already used token, when activation is retried, then it fails
- `IDT-UC02` [P1] User creates a project API key (IDT-R05, IDT-R06)
  - Given an active user and project, when an API key is created, then it authenticates requests for that project only
  - Given key creation, when it happens, then an auth event is logged
- `IDT-UC03` [P2] Admin manages groups and roles (IDT-R03, IDT-R04, IDT-R08)
  - Given a role with a permission in a parent group, when a member of a child group checks it, then the permission resolves via inheritance
  - Given a user without administer_keila, when admin endpoints are called, then access is denied

## projects (PRJ) - Newsletter projects owned by groups, project-scoped resources and credit-based delivery accounting.
- **Project**: name, group_id
- **CreditTransaction**: account_id, amount, valid_from, expires_at
- States Project: created -> active -> deleted
- `PRJ-R01` A project requires a name and an owning group; all project resources are scoped to it.
- `PRJ-R02` Contacts, campaigns, senders, forms, templates, files and API keys are only accessible within their project.
- `PRJ-R03` When credits are enabled, each message inserted for delivery consumes one credit from the project account.
- `PRJ-R04` Delivery aborts with insufficient_credits when the account lacks credits and with account_not_active when the cloud account is not active.
- `PRJ-R05` Credits carry validity windows; expired credits do not count toward the available balance.
- `PRJ-R06` On self-hosted instances credits are disabled and delivery is unlimited.

**Stories:**
- `PRJ-UC01` [P1] User creates a project inside their group (PRJ-R01, PRJ-R02)
  - Given a group member, when a project is created with a name, then it is owned by the group and isolates its resources
  - Given a resource of another project, when accessed by id, then it is not found
- `PRJ-UC02` [P2] Campaign delivery consumes credits (PRJ-R03, PRJ-R04, PRJ-R05)
  - Given credits enabled and a campaign with N recipients, when delivery runs, then N credits are consumed atomically with message insertion
  - Given insufficient credits, when delivery runs, then the transaction rolls back and delivery fails

## contacts (CON) - Contacts with custom data, dynamic segments, subscription forms, double opt-in flow, welcome emails and unsubscribe lifecycle.
- **Contact**: email, external_id, first_name, last_name, status, data, double_opt_in_at
- **Segment**: name, filter
- **Form**: name, field_settings, settings, sender_id
- **FormParams**: email, params, ip, cancelled_at
- States Contact: active -> unsubscribed | unreachable
- `CON-R01` A contact requires an email unique within the project; status defaults to active.
- `CON-R02` Custom data is a string map validated against per-form field definitions with cast and required flags; data is capped at 8 KB.
- `CON-R03` Form submission upserts the contact by email within the project using the form field settings.
- `CON-R04` When a form requires double opt-in, submission creates pending FormParams and sends a confirmation email instead of creating the contact.
- `CON-R05` Double opt-in confirmation requires a valid HMAC for the form and params; success creates or updates the contact and sets double_opt_in_at.
- `CON-R06` Opt-in emails are rate limited to a configurable max per email per form and max distinct forms per email; cancelled params still count until pruned.
- `CON-R07` Pending FormParams are pruned after a configurable retention period (default 30 days).
- `CON-R08` A welcome email is sent after successful subscription only when the form enables it and has a sender configured.
- `CON-R09` Segments are named JSON filters evaluated dynamically; campaign delivery intersects the segment filter with status active.
- `CON-R10` Unsubscribe via a signed link marks the message and sets the contact status to unsubscribed.
- `CON-R11` A spam complaint marks the contact unsubscribed; a permanent bounce marks it unreachable; soft bounces only log the event.
- `CON-R12` CSV import creates contacts with per-row error reporting and configurable conflict handling.

**Stories:**
- `CON-UC01` [P1] Visitor subscribes through a public form with double opt-in (CON-R03, CON-R04, CON-R05, CON-R06, CON-R08)
  - Given a double-opt-in form, when a visitor submits, then a FormParams is stored and a confirmation email is sent, not a contact
  - Given the confirmation link, when opened with valid HMAC, then the contact is created with double_opt_in_at set and welcome email may be sent
  - Given repeated submissions beyond the limits, when the limiter trips, then no further opt-in emails are sent
- `CON-UC02` [P1] Subscriber unsubscribes from a campaign email (CON-R10, CON-R11)
  - Given a message unsubscribe link, when confirmed, then unsubscribed_at is set once and contact status becomes unsubscribed
  - Given a complaint webhook, when processed, then the contact is unsubscribed
  - Given a hard bounce webhook, when processed, then the contact becomes unreachable
- `CON-UC03` [P2] User imports contacts and builds a segment (CON-R09, CON-R12, CON-R02)
  - Given a CSV file, when imported, then contacts are created and row errors reported
  - Given a segment filter, when a campaign targets it, then only active contacts matching the filter receive messages

## campaigns (CMP) - Campaign CRUD, audience targeting, scheduling, delivery orchestration, cloning and public archive links.
- **Campaign**: subject, preview_text, template_id, sender_id, segment_id, scheduled_for, sent_at, public_link_enabled, data
- **CampaignSettings**: send_at, track_opens, track_clicks
- States Campaign: draft -> scheduled -> sent
- `CMP-R01` A campaign requires subject, project and settings; template, sender and segment are optional associations.
- `CMP-R02` Sending requires a sender; the send changeset validates sender_id presence.
- `CMP-R03` scheduled_for must be at least the configured minimum offset in the future, and rescheduling a campaign already near delivery is rejected.
- `CMP-R04` Delivery locks the campaign row, rejects already-sent campaigns, stamps sent_at, and inserts one unrendered message per active contact matching the segment filter.
- `CMP-R05` Campaigns with zero matching recipients fail delivery with no_recipients and no messages are created.
- `CMP-R06` A failed delivery clears scheduled_for so the campaign returns to unscheduled state.
- `CMP-R07` Campaigns can be filtered by status draft, scheduled or sent and sorted by schedule, send time or update time.
- `CMP-R08` Cloning a campaign copies content and allows overriding fields such as segment and sender.
- `CMP-R09` A sent campaign is publicly viewable only when public_link_enabled is set.
- `CMP-R10` Campaign custom data is capped at 32 KB.

**Stories:**
- `CMP-UC01` [P1] User creates, schedules and delivers a campaign (CMP-R01, CMP-R02, CMP-R03, CMP-R04, CMP-R07)
  - Given a draft campaign, when scheduled_for is set beyond the minimum offset, then it is scheduled
  - Given a scheduled campaign, when the scheduler delivers it, then sent_at is stamped and messages are queued per recipient
  - Given an already sent campaign, when delivery is attempted, then it is rejected
- `CMP-UC02` [P2] User clones a campaign for a new send (CMP-R08)
  - Given a sent campaign, when cloned, then a new draft exists with copied content and overridable fields
- `CMP-UC03` [P2] Public reads a sent campaign archive link (CMP-R09)
  - Given a sent campaign with public link enabled, when the public URL is opened, then the campaign renders without login
  - Given public link disabled or unsent, when opened, then it is not found

## delivery (DLV) - Per-recipient message lifecycle, template rendering, sender adapters, rate limiting, sender verification and transactional messages.
- **Message**: recipient_email, subject, html_body, text_body, status, priority, render_attempt, sent_at, receipt
- **Sender**: name, from_email, from_name, reply_to, verified_from_email, config
- **SharedSender**: name, adapter, config
- **RateLimiterState**: sender_id, tokens, updated_at
- States Message: unrendered -> ready -> queued -> sent | failed
- `DLV-R01` Each recipient gets a message in unrendered state; the render worker personalizes template assigns and advances it to ready then queued.
- `DLV-R02` Delivery picks the sender adapter from sender configuration; supported adapters include SMTP, SES, Mailgun, Postmark, SendGrid and a local test adapter.
- `DLV-R03` Changing a sender from_email clears its verified_from_email until re-verified.
- `DLV-R04` Sender verification sends a token email; only the token link marks from_email as verified.
- `DLV-R05` Per-sender and per-adapter rate limits use a token bucket persisted in the database and shared across restarts.
- `DLV-R06` Transactional messages (double opt-in, welcome, sender verification) are delivered outside campaigns.
- `DLV-R07` Delivery and rendering run as background jobs with rescue workers for failed renders.
- `DLV-R08` Old messages are pruned periodically to bound storage growth.

**Stories:**
- `DLV-UC01` [P1] Campaign messages are rendered and delivered (DLV-R01, DLV-R02, DLV-R05, DLV-R07)
  - Given unrendered messages, when the render job runs, then each message gets personalized bodies and moves to ready/queued
  - Given a rate-limited sender, when the bucket empties, then delivery pauses until tokens refill
- `DLV-UC02` [P1] User configures and verifies a sender (DLV-R03, DLV-R04, DLV-R06)
  - Given a sender with from_email, when changed, then verification is reset
  - Given the verification email link, when opened, then from_email becomes verified_from_email
- `DLV-UC03` [P2] System sends a transactional message (DLV-R06)
  - Given a double opt-in or welcome event, when triggered, then a transactional message is queued without a campaign

## templates (TPL) - Reusable email templates with text/html/mjml/hybrid bodies and personalization assigns, scoped per project.
- **Template**: name, type, styles, assigns, html_body, text_body, mjml_body
- `TPL-R01` A template requires a name and a type of text, html, mjml or hybrid.
- `TPL-R02` Template bodies are stored per type - text_body, html_body and mjml_body fields.
- `TPL-R03` An assigns map defines personalization variables substituted during rendering.
- `TPL-R04` Templates belong to a project and are only usable by that project's campaigns and messages.
- `TPL-R05` Campaigns may reference a template; without one the campaign bodies are used directly.

**Stories:**
- `TPL-UC01` [P1] User creates a template for campaigns (TPL-R01, TPL-R02, TPL-R03, TPL-R04)
  - Given a project, when a template of type mjml is saved with assigns, then it is available to that project's campaigns
  - Given another project's template id, when referenced, then association validation fails
- `TPL-UC02` [P2] Campaign renders through a template (TPL-R03, TPL-R05)
  - Given a campaign with a template, when messages render, then assigns are substituted per recipient

## tracking (TRK) - Engagement tracking via open pixels and click redirects, unsubscribe links, bounce/complaint webhooks and campaign statistics.
- **TrackingEvent**: type, contact_id, message_id, data
- **Click**: message_id, link_id, clicked_at
- **Link**: url, message_id
- `TRK-R01` The first open sets opened_at on the message and logs an open event; subsequent opens do not duplicate the timestamp.
- `TRK-R02` The first click on a tracked link sets clicked_at and logs a click event with link data.
- `TRK-R03` Unsubscribe links are HMAC-signed per project and message; invalid signatures return not found.
- `TRK-R04` Unsubscribe via GET requires a confirmation step when the message was sent recently; the confirmed action unsubscribes once.
- `TRK-R05` SES SNS webhooks are accepted only with a valid signature; SubscriptionConfirmation messages are auto-confirmed.
- `TRK-R06` Permanent bounce webhooks trigger hard bounce handling, transient bounces soft bounce handling, and complaints complaint handling.
- `TRK-R07` Campaign statistics expose message counts and hourly time series of engagement events.
- `TRK-R08` Tracking events are pruned periodically to bound storage growth.

**Stories:**
- `TRK-UC01` [P1] Recipient opens an email and clicks a link (TRK-R01, TRK-R02)
  - Given a delivered message, when the open pixel loads, then opened_at is set once and an event logged
  - Given a tracked link, when clicked, then clicked_at is set and click event recorded
- `TRK-UC02` [P1] Recipient unsubscribes via email link (TRK-R03, TRK-R04, CON-R10)
  - Given a valid unsubscribe URL, when confirmed, then the contact becomes unsubscribed exactly once
  - Given a tampered HMAC, when the URL is opened, then not found is returned
- `TRK-UC03` [P2] Provider webhook updates engagement state (TRK-R05, TRK-R06)
  - Given a signed SNS notification of permanent bounce, when processed, then the contact becomes unreachable
  - Given an unsigned webhook, when received, then it is rejected with 403

## files (FIL) - User-uploaded files (images and assets) stored through pluggable storage adapters and served per project.
- **File**: uuid, project_id, filename, media_type, size, adapter, adapter_data
- `FIL-R01` Uploaded files are stored through the configured storage adapter and recorded with adapter name and adapter metadata.
- `FIL-R02` Files are addressed by UUID and served through adapter-provided URLs.
- `FIL-R03` Media type is validated by matching the filename extension type against the detected magic-number type.
- `FIL-R04` Files are scoped to a project; cross-project access returns not found.
- `FIL-R05` Deleting a file removes the stored object via its adapter and then the record.

**Stories:**
- `FIL-UC01` [P1] User uploads an image for a campaign (FIL-R01, FIL-R02, FIL-R03)
  - Given an image upload, when stored, then the file gets a UUID and an adapter URL
  - Given a mismatched content type, when uploaded, then validation fails
- `FIL-UC02` [P2] User deletes a file (FIL-R04, FIL-R05)
  - Given a project file, when deleted, then the adapter object and record are removed
  - Given another project's file id, when accessed, then it is not found

## Non-functional
- `NF01` Campaign delivery inserts messages in chunks of 5000 contacts per batch and enqueues rendering asynchronously via Oban.
- `NF02` Sender rate limits use a token-bucket algorithm with state persisted in the database so limits survive restarts.
- `NF03` Custom data fields are capped at 8 KB per contact and 32 KB per campaign by database constraints.
- `NF04` Double opt-in confirmation tokens and unsubscribe links are HMAC-SHA256 signatures verified with constant-time comparison.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream pentacent/keila main at commit 8ead5015753e42dbc40b71d23c76b150f5c68891.
- `A02` Keila Cloud-specific extensions (KeilaCloud.Accounts) are excluded; the spec covers the open-source core.
- `A03` Sender verification, bounce handling and tracking assume external services (SES SNS webhooks, adapter callbacks) deliver signed events.

## Constraints
- **team**: na: open-source project maintained by the pentacent/keila community; no single delivery team
- **deadline**: na: continuously released upstream project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source edition; Keila Cloud billing is out of scope
- **infra_allowed**: ['single VM or container running Phoenix with PostgreSQL', 'local filesystem for uploads and cache (Solid/ETS)', 'any SMTP relay or supported sender adapter (SES, Mailgun, Postmark, SendGrid)', 'optional AWS SES integration via ExAws']
- **infra_forbidden**: ['external message broker as a hard requirement (Oban runs on PostgreSQL)', 'object storage as a hard requirement (local storage adapter is default)', 'multi-region active-active database topology']

## Technical plan
- **backend**: Elixir/Phoenix + Ecto (postgrex) on PostgreSQL
- **jobs**: Oban queues on PostgreSQL: mailer, system_mailer, campaign_renderer, campaign_scheduler, system
- **frontend**: Phoenix LiveView + HEEx templates
- **mail**: Swoosh sender adapters: SMTP, SES via ExAws, Mailgun, Postmark, SendGrid, local test
- **storage**: local filesystem storage adapter; Solid/ETS for cache and rate-limit state
- **tracking**: Phoenix controller endpoints for open pixel, click redirect, unsubscribe links and provider webhooks
- `D01` Use a single PostgreSQL repository for relational data and Oban queues
  - because: credits, segments, messages and tracking need relational integrity while Oban runs on the same database (constraints.infra_allowed; NF01-NF03)
  - rejected: document store plus a separate external queue broker
  - accepted_loss: PostgreSQL is a hard runtime dependency
  - revisit_when: write throughput outgrows a single PostgreSQL instance
- `D02` Run all async work (render, delivery, scheduling, pruners) as Oban jobs on PostgreSQL
  - because: self-hosters get reliable background processing without operating Redis or another broker (constraints.infra_allowed)
  - rejected: external job broker such as Sidekiq or a message queue
  - accepted_loss: job throughput is bounded by PostgreSQL
  - revisit_when: delivery volume requires dedicated queue infrastructure
- `D03` Abstract outbound mail behind Swoosh sender adapters
  - because: one behaviour covers SMTP, SES, Mailgun, Postmark and SendGrid so each self-hoster picks a provider (constraints.infra_allowed; DLV-R02)
  - rejected: a single hard-coded email service provider
  - accepted_loss: per-adapter verification and rate-limit quirks to maintain
  - revisit_when: a provider API change breaks the adapter contract
- `D04` Sign public opt-in and unsubscribe links with HMAC instead of stored tokens
  - because: links must verify without session state or a token table lookup (NF04)
  - rejected: opaque single-use tokens persisted server-side
  - accepted_loss: links cannot be revoked individually before their signature window ends
  - revisit_when: compliance requires instant revocation of outstanding links

## Data model
- **Campaign**: subject: string, preview_text: string, template_id: uuid, sender_id: uuid, segment_id: uuid, scheduled_for: timestamp, sent_at: timestamp, public_link_enabled: boolean, data: json
  - template_id -> Template (many-to-one)
  - sender_id -> Sender (many-to-one)
  - segment_id -> Segment (many-to-one)
  - Campaign -> CampaignSettings (one-to-one)
  - Campaign -> Message (one-to-many)
- **CampaignSettings**: send_at: timestamp, track_opens: boolean, track_clicks: boolean
  - CampaignSettings -> Campaign (one-to-one)
- **Contact**: email: string, external_id: string, first_name: string, last_name: string, status: string, data: json, double_opt_in_at: timestamp
  - contact_id -> TrackingEvent (one-to-many)
  - recipient_email -> Message (one-to-many)
- **Segment**: name: string, filter: json
  - segment_id -> Campaign (one-to-many)
- **Form**: name: string, field_settings: json, settings: json, sender_id: uuid
  - sender_id -> Sender (many-to-one)
  - Form -> FormParams (one-to-many)
- **FormParams**: email: string, params: json, ip: string, cancelled_at: timestamp
  - FormParams -> Form (many-to-one)
- **Message**: recipient_email: string, subject: string, html_body: string, text_body: string, status: string, priority: int, render_attempt: int, sent_at: timestamp, receipt: json
  - recipient_email -> Contact (many-to-one)
  - message_id -> TrackingEvent (one-to-many)
  - message_id -> Click (one-to-many)
  - message_id -> Link (one-to-many)
- **Sender**: name: string, from_email: string, from_name: string, reply_to: string, verified_from_email: string, config: json
  - sender_id -> Campaign (one-to-many)
  - sender_id -> Form (one-to-many)
  - sender_id -> RateLimiterState (one-to-one)
- **SharedSender**: name: string, adapter: string, config: json
- **RateLimiterState**: sender_id: uuid, tokens: float, updated_at: timestamp
  - sender_id -> Sender (many-to-one)
- **File**: uuid: uuid, project_id: uuid, filename: string, media_type: string, size: int, adapter: string, adapter_data: json
  - project_id -> Project (many-to-one)
- **User**: email: string, password_hash: string, given_name: string, family_name: string, locale: string, activated_at: timestamp
  - User -> Group (many-to-many)
  - User -> Token (one-to-many)
  - User -> ApiKey (one-to-many)
  - user_id -> AuthEvent (one-to-many)
  - actor_id -> AuthEvent (one-to-many)
- **Group**: name: string, parent: uuid
  - parent -> Group (many-to-one)
  - group_id -> Project (one-to-many)
- **Role**: name: string, permissions: list, inherited: list
  - permissions -> Permission (many-to-many)
  - inherited -> Role (many-to-many)
- **Permission**: name: string
  - permissions -> Role (many-to-many)
- **Token**: scope: string, user_id: uuid, expires_at: timestamp
  - user_id -> User (many-to-one)
- **ApiKey**: user_id: uuid, project_id: uuid, name: string
  - user_id -> User (many-to-one)
  - project_id -> Project (many-to-one)
- **AuthEvent**: type: string, user_id: uuid, actor_id: uuid, ip: string, data: json
  - user_id -> User (many-to-one)
  - actor_id -> User (many-to-one)
- **Project**: name: string, group_id: uuid
  - group_id -> Group (many-to-one)
  - account_id -> CreditTransaction (one-to-many)
  - Project -> File (one-to-many)
  - Project -> ApiKey (one-to-many)
- **CreditTransaction**: account_id: uuid, amount: int, valid_from: timestamp, expires_at: timestamp
  - account_id -> Project (many-to-one)
- **Template**: name: string, type: string, styles: string, assigns: json, html_body: string, text_body: string, mjml_body: string
  - template_id -> Campaign (one-to-many)
- **TrackingEvent**: type: string, contact_id: uuid, message_id: uuid, data: json
  - contact_id -> Contact (many-to-one)
  - message_id -> Message (many-to-one)
- **Click**: message_id: uuid, link_id: uuid, clicked_at: timestamp
  - message_id -> Message (many-to-one)
  - link_id -> Link (many-to-one)
- **Link**: url: string, message_id: uuid
  - message_id -> Message (many-to-one)

## Contracts
- Contract `campaign-render-delivery` [job] campaigns -> delivery (CMP-R02, CMP-R03, CMP-R04, CMP-R05, CMP-R06, DLV-R01, DLV-R07)
  - idempotency: delivery inserts one unrendered message per active contact; re-runs are bounded by message status and render_attempt (DLV-R01, CMP-R04)
  - on_failure: Oban rescue workers retry failed renders; a failed delivery clears scheduled_for so the campaign returns to unscheduled (DLV-R07, CMP-R06)
- Contract `scheduled-campaign-scan` [job] campaigns -> delivery (CMP-R03, CMP-R04, CMP-R06)
  - idempotency: the scheduler cron re-evaluates scheduled_for each minute; sent campaigns are rejected by the delivery lock (CMP-R03, CMP-R04)
  - on_failure: Oban Lifeline rescues stuck jobs; failed delivery resets scheduled_for (CMP-R06, DLV-R07)
- Contract `subscribe-double-opt-in` [http] contacts -> Anonymous subscriber (CON-R03, CON-R04, CON-R05, CON-R06, CON-R08)
  - idempotency: form submission upserts by email; unsubscribe is idempotent on timestamp (CON-R03, CON-R10)
- Contract `tracking-endpoints` [http] tracking -> Email recipient (TRK-R01, TRK-R02, TRK-R03, TRK-R04)
  - idempotency: only the first open/click sets timestamps and logs events; unsubscribe requires confirmation for recent sends (TRK-R01, TRK-R02, TRK-R04)
- Contract `provider-webhooks` [http] Email provider webhook -> tracking -> contacts (TRK-R05, TRK-R06, CON-R11)
  - idempotency: SNS webhook accepted only with valid signature; SubscriptionConfirmation auto-confirmed (TRK-R05)
- Contract `public-campaign-archive` [http] campaigns -> Public visitor (CMP-R09, TRK-R07)
  - idempotency: archive is publicly viewable only when public_link_enabled is set (CMP-R09)
- Contract `project-api` [http] identity -> API client -> Web UI user (IDT-R05, PRJ-R01, PRJ-R02)
  - idempotency: per-project API keys scope access; cross-project references are rejected (IDT-R05, PRJ-R02)
- Contract `file-uploads` [http] files -> Web UI user (FIL-R01, FIL-R02, FIL-R03, FIL-R04, FIL-R05)
  - idempotency: upload stores adapter_data keyed by uuid; delete removes through the configured adapter (FIL-R01, FIL-R02)

---
Gate status: OK
