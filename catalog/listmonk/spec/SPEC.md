# Spec (generated; do not edit)

**Self-hosted newsletter and mailing-list manager where admins manage subscribers and lists, send templated campaigns at controlled rates and process bounces automatically.**  (size M)

**Users:** admin: Listmonk user who manages lists, subscribers, campaigns, templates and settings; subscriber: Email recipient who can confirm subscriptions, unsubscribe or manage preferences through signed public links; campaign_manager: Background sending manager that scans due campaigns and pushes messages to messenger workers; bounce_processor: Mailbox scanner and webhook endpoints that record bounce events

**Scope:** subscriber and list management, single or double opt-in subscriptions and blocklisting; campaign lifecycle, scheduling, audience selection, rate-limited sending and tracking; bounce recording, per-type thresholds and automatic unsubscribe, blocklist or delete actions

**Out of scope:** admin authentication, users, roles, OIDC and two-factor setup; media storage providers and file serving; transactional e-mail API and messenger plugin implementations; subscriber CSV/ZIP bulk import pipeline internals beyond recorded limits; the visual drag-and-drop template editor and admin UI rendering

## subscriptions (SUB) - Subscribers, mailing lists, single or double opt-in subscription statuses and public self-service links.
- **Subscriber**: id, uuid, email, name, attribs, status, created_at, updated_at
- **List**: id, uuid, name, type, optin, status, tags, description, created_at, updated_at
- **Subscription**: subscriber_id, list_id, meta, status, created_at, updated_at
- States Subscriber: enabled -> disabled | blocklisted | deleted
- States List: active -> archived
- States Subscription: unconfirmed -> confirmed -> unsubscribed
- `SUB-R01` Subscriber e-mail addresses are unique case-insensitively through a unique index on the lowercased address, and every subscriber also has a unique uuid.
- `SUB-R02` Subscriber status is one of enabled, disabled or blocklisted and defaults to enabled.
- `SUB-R03` Lists are typed public, private or temporary, have opt-in mode single or double defaulting to single, and status active or archived defaulting to active.
- `SUB-R04` A subscription row joins one subscriber and one list with status unconfirmed, confirmed or unsubscribed and defaults to unconfirmed.
- `SUB-R05` When a new subscriber is inserted without preconfirmation and opt-in confirmation is enabled, subscriptions on double opt-in lists stay unconfirmed and a confirmation e-mail is sent.
- `SUB-R06` The opt-in confirmation sender is throttled to at most 5000 confirmations per 10-minute window.
- `SUB-R07` Public opt-in, unsubscribe, manage-preferences and message links are cryptographically signed URLs.
- `SUB-R08` Blocklisting a subscriber sets every one of their subscription rows to unsubscribed in the same operation.
- `SUB-R09` Deleting a subscriber cascades to their subscription rows, but campaign view and link-click rows survive with subscriber_id set to null.
- `SUB-R10` Temporary lists are meant for one-shot imports and campaigns, distinct from public and private lists.
- `SUB-R11` List tags are limited to 100 characters per tag by the varchar array column.
- `SUB-R12` Subscriber e-mail input longer than 1000 characters is rejected during import or API validation.

**Stories:**
- `SUB-UC01` [P1] Visitor subscribes to a double opt-in public list (SUB-R04, SUB-R05, SUB-R06, SUB-R07)
  - Given a double opt-in list, when a new visitor subscribes without preconfirmation, then the subscription is unconfirmed and a signed confirmation e-mail is sent
  - Given 5000 confirmations already sent in the window, when another subscription arrives, then the confirmation send is throttled
- `SUB-UC02` [P1] Admin blocklists a subscriber (SUB-R02, SUB-R08)
  - Given a subscriber with three confirmed subscriptions, when the admin blocklists them, then all three subscriptions become unsubscribed
- `SUB-UC03` [P2] Subscriber row is deleted after tracking data exists (SUB-R09)
  - Given campaign views recorded for a subscriber, when the subscriber is deleted, then the view rows remain with subscriber_id null

## campaigns (CMP) - Campaign content, lifecycle transitions, audience selection, scheduling, sending rate control and open or click tracking.
- **Campaign**: id, uuid, name, subject, from_email, body, content_type, type, status, send_at, messenger, template_id, to_send, sent, max_subscriber_id, last_subscriber_id, archive, archive_slug, started_at, created_at
- **CampaignList**: campaign_id, list_id, list_name
- **CampaignView**: id, campaign_id, subscriber_id, created_at
- **Link**: id, uuid, url, created_at
- **LinkClick**: id, campaign_id, link_id, subscriber_id, created_at
- States Campaign: draft -> scheduled -> running -> paused -> running | cancelled | finished
- `CMP-R01` Campaign status is one of draft, scheduled, running, paused, cancelled or finished and defaults to draft.
- `CMP-R02` A campaign may move to draft only from scheduled, to scheduled only from draft or paused, to running only from draft or paused, to paused only from running, and to cancelled only from running or paused; violating transitions return a validation error.
- `CMP-R03` Scheduling requires a send_at timestamp; clearing send_at on a scheduled campaign drops it back to draft.
- `CMP-R04` Campaign content edits are allowed only while the campaign is draft, paused or scheduled.
- `CMP-R05` The scanner picks campaigns that are running or scheduled with send_at in the past and marks them running.
- `CMP-R06` Audience selection excludes blocklisted subscribers entirely; on double opt-in lists a regular campaign picks only confirmed subscriptions while single opt-in lists pick any status except unsubscribed, and opt-in campaigns target only unconfirmed subscriptions of double opt-in lists.
- `CMP-R07` Sending batches default to batch size 1000, one concurrent worker and message rate 1 per worker when configuration values are invalid.
- `CMP-R08` When the number of send errors in a campaign pipe reaches the configured maximum, the campaign is automatically paused.
- `CMP-R09` Campaign progress resumes through the last_subscriber_id cursor so a paused-and-resumed or restarted campaign does not resend to already-processed subscribers.
- `CMP-R10` Deleting a list detaches it from campaigns with list_id null while the copied list_name remains, so sent-campaign records keep their original audience labels.
- `CMP-R11` Open tracking inserts a campaign view row per pixel hit and click tracking records rows per link, both surviving subscriber deletion through null foreign keys.
- `CMP-R12` Tracking can be globally disabled or anonymized to non-individual counting, in which case per-subscriber tracking rows and unsubscribe signatures are omitted.
- `CMP-R13` Archived campaigns are publicly viewable by unique archive slug only when archive is enabled, type is regular and status is running, paused or finished.
- `CMP-R14` Messages carry the unsubscribe header when configured, and template compilation errors reject the campaign before sending.

**Stories:**
- `CMP-UC01` [P1] Admin schedules and sends a campaign (CMP-R01, CMP-R02, CMP-R03, CMP-R05)
  - Given a draft campaign with a future send_at, when the admin schedules it, then status becomes scheduled
  - Given a scheduled campaign whose send_at passed, when the scanner runs, then the campaign becomes running
  - Given a running campaign, when the admin tries to revert it to draft, then the request is rejected
- `CMP-UC02` [P1] Campaign audience respects opt-in status (CMP-R06)
  - Given a double opt-in list with unconfirmed and confirmed subscriptions, when a regular campaign sends, then only confirmed subscribers receive it
  - Given a blocklisted subscriber on a confirmed subscription, when audiences are selected, then they are excluded
- `CMP-UC03` [P1] Sending hits repeated errors (CMP-R07, CMP-R08, CMP-R09)
  - Given send errors reaching the configured maximum, when the pipe processes them, then the campaign is auto-paused and can resume from its cursor
- `CMP-UC04` [P2] Subscriber opens and clicks a tracked campaign (CMP-R11, CMP-R12)
  - Given tracking enabled, when the pixel loads, then a campaign view row is recorded
  - Given tracking globally disabled, when the message renders, then no tracking pixel or click-wrapped links are embedded

## bounces (BNC) - Bounce ingestion through mailbox scanning and provider webhooks, per-type counting and automatic subscriber actions.
- **Bounce**: id, subscriber_id, campaign_id, type, source, meta, created_at
- **BounceAction**: type, count, action
- States Bounce: recorded -> deleted
- `BNC-R01` Bounce type is one of soft, hard or complaint, and settings must define a count threshold and action for each of the three types.
- `BNC-R02` Configured bounce actions must be one of none, unsubscribe, blocklist or delete, and each type count must be a positive integer.
- `BNC-R03` Recording a bounce counts prior bounces of the same type for the subscriber plus the current one, and applies the configured action once the count reaches the threshold.
- `BNC-R04` The unsubscribe action sets all the subscriber subscription rows to unsubscribed, blocklist sets subscriber status to blocklisted, and delete removes the subscriber row entirely.
- `BNC-R05` No new bounce is recorded for a subscriber who is already blocklisted or whose count already exceeds the threshold, so the bounces table stops growing for them.
- `BNC-R06` Bounce webhooks exist for SES, Azure, Sendgrid, Postmark, ForwardEmail and Lettermint, each enabled independently and only active when webhook processing is enabled globally.
- `BNC-R07` The Sendgrid webhook key must be a base64-encoded ECDSA public key and is required when the Sendgrid integration is enabled.
- `BNC-R08` The Azure webhook validates a shared secret carried in a configurable HTTP header that must itself be a valid header name.
- `BNC-R09` Bounce sources recorded on rows distinguish mailbox scanning from each webhook provider.
- `BNC-R10` Admins can bulk-blocklist subscribers selected by bounce criteria, which both blocklists them and unsubscribes every subscription row in one operation.
- `BNC-R11` Deleting a subscriber removes all their bounce rows.
- `BNC-R12` Bounce counting treats soft, hard and complaint as independent counters because the count query filters by type.

**Stories:**
- `BNC-UC01` [P1] Hard bounces reach the blocklist threshold (BNC-R01, BNC-R03, BNC-R04, BNC-R05)
  - Given a hard-bounce threshold of 2 with action blocklist, when the second hard bounce for a subscriber is recorded, then the subscriber becomes blocklisted
  - Given the now-blocklisted subscriber, when further bounces arrive, then no additional bounce rows are recorded
- `BNC-UC02` [P1] Provider webhook delivers a complaint (BNC-R06, BNC-R07, BNC-R09, BNC-R12)
  - Given Sendgrid webhooks enabled with a valid ECDSA key, when a complaint event arrives, then a complaint-typed bounce is recorded and counted independently of soft bounces
- `BNC-UC03` [P2] Admin configures invalid bounce settings (BNC-R01, BNC-R02)
  - Given a soft action count of zero, when settings are validated, then validation fails requiring a positive count

## Non-functional
- `NF01` The sending manager enforces a configurable message rate per worker and optional sliding-window rate limiting so downstream SMTP providers are not overwhelmed.
- `NF02` Bounce recording, blocklisting and deletion run inside a single SQL statement per event so partial state is never committed.
- `NF03` Campaign progress is resumable through max_subscriber_id and last_subscriber_id cursors persisted on the campaign row.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 185b0a6 on master; coverage is partial and limited to the stated focus.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint verified
- **deadline**: na: no deadline; continuous upstream development on master
- **budget_monthly**: na: self-hosted Go binary + PostgreSQL stack with no mandated cloud spend
- **infra_allowed**: ['single host or container running the listmonk binary plus PostgreSQL', 'SMTP provider reachable for campaign, opt-in and transactional sends (smtppool)', 'inbound HTTPS for public opt-in/unsubscribe links and bounce webhooks', 'cron/CLI for the sending manager and periodic tasks']
- **infra_forbidden**: ['databases other than PostgreSQL; listmonk requires Postgres as its data store', 'serverless or ephemeral hosts that cannot run a persistent sending manager and SMTP pool']

## Technical plan
- **language**: Go single binary (Echo v5 HTTP, sqlx + goyesql queries, koanf config)
- **db**: PostgreSQL only; schema managed by embedded goyesql migrations via --install/--upgrade
- **smtp**: smtppool connection pool for all outbound mail (campaigns, opt-in, transactional)
- **sending**: campaign manager scans due campaigns; messenger workers push at configured rate with resumable cursors (NF01, NF03)
- **inbound**: signed public links for opt-in/unsubscribe/preferences; per-provider bounce webhooks plus POP3 mailbox scanning
- `D01` Campaign sending is cursor-resumable via max_subscriber_id/last_subscriber_id persisted on the campaign row
  - because: NF03 requires surviving restarts and pauses without resending; DB cursors keep progress transactional with send bookkeeping
  - rejected: in-memory offsets or external queue brokers (rejected: no NF requires a broker; cursors make resume state inspectable and crash-safe)
  - accepted_loss: cursor granularity is subscriber-id ordered; reordering mid-campaign can skip or repeat edge cases
  - revisit_when: campaign sizes or send latency make cursor polling a bottleneck
- `D02` Bounce handling records the event and applies threshold actions in a single SQL statement per bounce
  - because: NF02 forbids partial state; counting prior bounces plus applying unsubscribe/blocklist/delete atomically avoids races between concurrent webhook and scanner events
  - rejected: multi-step application logic with intermediate commits (rejected: NF02 requires atomicity per event)
  - accepted_loss: complex per-type threshold logic is compressed into SQL; harder to unit test than Go code
  - revisit_when: bounce rules outgrow what a single statement can express
- `D03` Public subscriber links are cryptographically signed URLs; tracking pixels and click links are stored rows keyed by campaign/link/subscriber
  - because: SUB-R07 requires unforgeable opt-in links, and CMP-R11 needs durable per-subscriber tracking that survives subscriber deletion via null FKs
  - rejected: session-based subscriber auth or cascade-deleting tracking rows (rejected: signed URLs need no accounts; CMP-R11 requires surviving analytics)
  - accepted_loss: signed links cannot be revoked individually; tracking rows accumulate after subscriber deletion
  - revisit_when: link revocation or GDPR-style tracking purge becomes a requirement
- `D04` Audience selection resolves opt-in status per list type at send time (confirmed-only for double opt-in, non-unsubscribed for single)
  - because: CMP-R06 defines different semantics per opt-in mode and campaign type; resolving at send keeps lists editable without rewriting audiences
  - rejected: materialized audience snapshots per campaign (rejected: CMP-R06 evaluates live subscription status; snapshots would go stale)
  - accepted_loss: audience can shift between scheduling and sending as subscriptions change
  - revisit_when: campaigns need frozen audiences for audit or A/B reproducibility

## Data model
- **Subscriber**: id, uuid, email, name, attribs, status, created_at, updated_at
  - subscriber_id -> Subscription (one-to-many)
  - subscriber_id -> Bounce (one-to-many)
- **List**: id, uuid, name, type, optin, status, tags, description, created_at, updated_at
  - list_id -> Subscription (one-to-many)
  - list_id -> CampaignList (one-to-many)
- **Subscription**: subscriber_id, list_id, meta, status, created_at, updated_at
  - subscriber_id -> Subscriber (many-to-one)
  - list_id -> List (many-to-one)
- **Campaign**: id, uuid, name, subject, from_email, body, content_type, type, status, send_at, messenger, template_id, to_send, sent, max_subscriber_id, last_subscriber_id, archive, archive_slug, started_at, created_at
  - campaign_id -> CampaignList (one-to-many)
  - campaign_id -> CampaignView (one-to-many)
  - campaign_id -> LinkClick (one-to-many)
  - campaign_id -> Bounce (one-to-many)
- **CampaignList**: campaign_id, list_id, list_name
  - campaign_id -> Campaign (many-to-one)
  - list_id -> List (many-to-one)
- **CampaignView**: id, campaign_id, subscriber_id, created_at
  - campaign_id -> Campaign (many-to-one)
  - subscriber_id -> Subscriber (many-to-one)
- **Link**: id, uuid, url, created_at
- **LinkClick**: id, campaign_id, link_id, subscriber_id, created_at
  - campaign_id -> Campaign (many-to-one)
  - link_id -> Link (many-to-one)
  - subscriber_id -> Subscriber (many-to-one)
- **Bounce**: id, subscriber_id, campaign_id, type, source, meta, created_at
  - subscriber_id -> Subscriber (many-to-one)
  - campaign_id -> Campaign (many-to-one)
- **BounceAction**: type, count, action

## Contracts
- Contract `campaign_send` [queue] campaigns -> SMTP relay -> bounces (CMP-R05, CMP-R06, CMP-R07, CMP-R08, CMP-R09, CMP-R14)
  - idempotency: per-subscriber progress resumes via last_subscriber_id cursor; already-processed subscribers are not resent (CMP-R09)
  - on_failure: send errors are counted per pipe and auto-pause the campaign at the configured max; worker restarts resume from the persisted cursor (CMP-R08, CMP-R09, NF03)
- Contract `bounce_ingest` [http] ['bounce webhook providers', 'mailbox scanner'] -> bounces (BNC-R01, BNC-R03, BNC-R04, BNC-R05, BNC-R06, BNC-R08, BNC-R09)
  - idempotency: recording is a single atomic statement; already-blocklisted or over-threshold subscribers stop accruing bounce rows (BNC-R03, BNC-R05)
- Contract `public_links` [http] subscriptions -> subscriber (SUB-R05, SUB-R06, SUB-R07, SUB-R08)
  - idempotency: opt-in, unsubscribe and preferences links are signed URLs; repeated submits are idempotent on subscription status (SUB-R07, SUB-R08)
- Contract `tracking_pixels` [http] campaigns -> email clients (CMP-R11, CMP-R12, CMP-R13)
  - idempotency: open tracking inserts one campaign view row per pixel hit; anonymized mode records non-individual counts only (CMP-R11, CMP-R12)
- Contract `admin_api` [http] ['subscriptions', 'campaigns', 'bounces'] -> admin SPA -> REST API clients (SUB-R01, SUB-R02, SUB-R03, SUB-R12, CMP-R01, CMP-R02, CMP-R04)
  - idempotency: entity writes validate status transitions and unique email per SUB-R01/CMP-R02

---
Gate status: OK
