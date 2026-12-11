# Spec (generated; do not edit)

**Open-source, Sentry-API-compatible error tracking platform where organizations ingest events via DSN-authenticated envelopes, triage grouped issues, and monitor uptime with alerts.**  (size M)

**Users:** owner: Organization owner with unrestricted access including billing and settings; admin: Organization admin who can manage teams, projects and members within their scope; manager: Manager with admin access on all teams and member administration; member: Member who can view and act on events, issues and releases within their teams; sdk_client: External Sentry-compatible SDK or script authenticating with a project DSN or API token

**Scope:** DSN-authenticated event ingestion with throttling, dedup, PII scrubbing and issue grouping; Issue lifecycle (unresolved, resolved, ignored), assignment, comments, search and user reports; Multi-tenant organizations with role scopes, teams, projects, environments and API tokens; Uptime monitors with debounced up/down state and public status pages; Event-count and uptime alerts delivered to email or webhook recipients; Releases, deploys and resolve-in-release semantics

**Out of scope:** user authentication flows, SSO providers and invitation email mechanics; Stripe billing, subscriptions, quotas enforcement internals and metered overage reporting; performance tracing, span analytics, logs pipeline and OTLP ingest details; source map and debug symbol upload processing internals; importer from other tools, MCP server and wizard onboarding; frontend UI behavior and Django admin

## ingest (EVT) - Sentry-compatible event ingestion authenticated by project DSN, with throttling, PII scrubbing and issue grouping.
- **IngestEnvelope**: projectId, header, items, receivedAt
- **ProcessingEvent**: projectId, organizationId, issueHash, title, level, transaction, metadata, eventData, tags, releaseId, uuid, received
- **ProjectKey**: id, projectId, publicKey, isActive, rateLimitCount, rateLimitWindow, name
- States ProcessingEvent: received -> queued -> processed | dropped (throttle, duplicate event id, invalid payload)
- `EVT-R01` Envelope POST authenticates with project_id plus a sentry_key or glitchtip_key UUID matching an active ProjectKey of that project; missing or invalid credentials are rejected with 403.
- `EVT-R02` Non-POST methods on the envelope endpoint are rejected with 405; a DSN key that is not a valid UUID or a project id outside the bigint range is rejected as invalid.
- `EVT-R03` Each incoming event is sampled independently against both the organization event_throttle_rate and the project event_throttle_rate; the event is dropped when either sample rejects it.
- `EVT-R04` A throttle rate of 0 accepts every event and 100 rejects every event; values between drop that percentage of events probabilistically.
- `EVT-R05` A throttled request is answered 429 with a Retry-After derived from the throttle percentage, using 600 seconds for a hard block; repeated invalid DSN attempts are block-cached for 30 seconds.
- `EVT-R06` An event item whose event_id was already seen within the dedup cache window is skipped, making re-delivery of the same client event idempotent.
- `EVT-R07` Decompressed envelope bodies are capped at 5 MB by default and oversized bodies are rejected with 413 before any item is processed.
- `EVT-R08` Only globally routable client IPs are recorded on the event user; the IP is anonymized when the project or its organization has scrub_ip_addresses enabled.
- `EVT-R09` Every payload passes through server-side PII scrubbing resolved from the project's scrub_config with fallback to the fleet-wide default; a disabled scrubber leaves the payload untouched.
- `EVT-R10` The issue grouping hash is computed from title, culprit, event type and fingerprint, so identical errors group into one issue regardless of timestamp or release.
- `EVT-R11` An event matching a known project and hash attaches to the existing issue; otherwise a new issue and its hash are created atomically under a per-project unique constraint.
- `EVT-R12` A new event on a resolved issue reopens it to unresolved unless the event's release equals the release it was resolved in; ignored issues are never reopened by ingest.
- `EVT-R13` Supported envelope item types are event, transaction, span, log, otel_log, user_report and feedback; other item types are acknowledged and skipped.
- `EVT-R14` The project's first_event timestamp is set once by the first accepted event and never overwritten afterwards.

**Stories:**
- `EVT-UC01` [P1] SDK client sends an error event envelope and it becomes a stored event on an issue (EVT-R01, EVT-R06, EVT-R10, EVT-R11)
  - Given a valid project DSN, when an event item is posted, then the event is queued for processing and acknowledged
  - Given the same event_id posted twice, when the second request arrives, then the duplicate item is skipped
- `EVT-UC02` [P1] High-volume project exceeds its event quota and events are sampled out (EVT-R03, EVT-R04, EVT-R05)
  - Given an organization throttle of 50, when many events arrive, then roughly half are processed and the rest get 429 with Retry-After
  - Given a project throttle of 100, when any event arrives, then it is rejected with 429 and Retry-After of 600 seconds
- `EVT-UC03` [P2] Repeated identical exceptions group into a single issue with growing count (EVT-R10, EVT-R11, EVT-R12)
  - Given two events with the same title, culprit, type and fingerprint, when both are processed, then they attach to the same issue and the count increases
  - Given a resolved issue whose resolved_in_release differs from the event release, when a new matching event arrives, then the issue reopens as unresolved

## issues (ISS) - Issue lifecycle — grouping, status transitions, assignment, comments, search and user reports.
- **Issue**: id, projectId, shortId, type, title, culprit, metadata, firstSeen, count, status, level, firstReleaseId, resolvedInReleaseId, assignedToOrgUserId, assignedToTeamId, isPublic, isDeleted
- **IssueEvent**: id, issueId, projectId, organizationId, eventId, timestamp, level, title, transaction, data, tags, hashes, releaseId
- **Comment**: id, issueId, userId, text, created
- **UserReport**: id, projectId, issueId, eventId, name, email, comments
- States Issue: unresolved -> resolved | ignored ; resolved -> unresolved (reopen on new event); ignored -> unresolved (manual only)
- `ISS-R01` An issue status is one of unresolved, resolved or ignored; ingest-created issues default to unresolved.
- `ISS-R02` Resolving an issue optionally records resolved_in_release when an explicit release version or in_next_release is given; clearing the status clears resolved_in_release.
- `ISS-R03` Assigning an issue accepts either an organization user or a team, never both — enforced by a database check constraint.
- `ISS-R04` Each issue gets a per-project incrementing short_id displayed as PROJECT_SLUG-BASE32, unique within the project.
- `ISS-R05` Bulk issue updates apply the same status, assignee or is_public change to every issue matching the filter set; omitting ids without a status-only change is rejected with 400.
- `ISS-R06` Bulk resolution without explicit ids defaults to issues whose status is unresolved.
- `ISS-R07` Deleting issues is a soft delete (is_deleted flag) processed asynchronously; already-deleted issues are excluded from subsequent operations.
- `ISS-R08` Ignored issues never trigger event-count alerts and are excluded from alert candidate scans.
- `ISS-R09` Issue text search uses a Postgres full-text vector over title plus filters on project, environment, first_seen range and free-text query tokens such as is:unresolved.
- `ISS-R10` A user report is unique per (project, event_id) so resubmitting feedback for the same event does not duplicate it.
- `ISS-R11` Comments on an issue are ordered newest first and may be authored by an organization member or left unattributed.
- `ISS-R12` An issue can be marked public (is_public) making it visible without authentication on the shareable issue page.
- `ISS-R13` Issue listing sort options are last_seen, first_seen, count and priority, each ascending or descending.

**Stories:**
- `ISS-UC01` [P1] Member triages the issue list, resolves a spike and assigns it to a teammate (ISS-R01, ISS-R02, ISS-R03, ISS-R09)
  - Given an unresolved issue, when a member sets status resolved with in_next_release, then resolved_in_release points to the latest release
  - Given a filter is:unresolved, when the member resolves in bulk, then every matching issue becomes resolved
- `ISS-UC02` [P1] Member silences a noisy issue by ignoring it (ISS-R01, ISS-R08)
  - Given a noisy unresolved issue, when a member sets status ignored, then it no longer appears in alert scans
  - Given an ignored issue, when new events arrive, then it stays ignored
- `ISS-UC03` [P2] End user submits a bug report attached to an event (ISS-R10)
  - Given a user report for (project, event_id), when the same pair is submitted again, then the duplicate is rejected by the unique constraint

## organizations (ORG) - Multi-tenant organizations with role-scoped members, teams, projects, environments and API tokens.
- **Organization**: id, slug, name, isAcceptingEvents, eventThrottleRate, openMembership, scrubIpAddresses, meteredBillingEnabled, overageSpendCapCents, stripeCustomerId, isDeleted
- **OrganizationUser**: id, organizationId, userId, email, role
- **Team**: id, slug, organizationId, members, projects
- **Project**: id, slug, name, organizationId, platform, firstEvent, scrubIpAddresses, eventThrottleRate, scrubConfig, isDeleted
- **Environment**: id, name, organizationId, projects, isHidden
- **APIToken**: id, userId, label, token, scopes, created
- States OrganizationUser: pending (no user) -> active ; deleted -> removed
- States Project: active -> deleted (soft)
- `ORG-R01` Every organization has a unique slug derived from its name, lowercase, and a slug made only of digits is rejected.
- `ORG-R02` Organization membership has exactly one role — member, admin, manager or owner — each mapping to a fixed set of scopes checked per request.
- `ORG-R03` The first user added to an organization is always assigned the owner role.
- `ORG-R04` A pending membership (email set, user null) becomes active when the invited user accepts; (user, organization) and (email, organization) pairs are unique.
- `ORG-R05` Project slugs are unique per organization and reserved slugs are suffixed to stay unique.
- `ORG-R06` Deleting a project or organization is a soft delete (is_deleted) that hides it from normal queries; organizations also reject member queries while deleted.
- `ORG-R07` A team is a named group of organization users linked to projects; (slug, organization) is unique and open_membership controls whether any member can join any team.
- `ORG-R08` An environment name is unique per organization and links to projects through an EnvironmentProject join that can hide it from listings.
- `ORG-R09` Creating a project automatically creates its first ProjectKey (DSN credential) so every project can receive events immediately.
- `ORG-R10` API tokens belong to a user and carry BitField scopes (project/team/org/event/member read-write-admin); each request checks the required scope.
- `ORG-R11` When is_accepting_events is false every incoming event for the organization is rejected with 429; the quota check uses event_throttle_rate instead of toggling it.
- `ORG-R12` Organization and project event_throttle_rate values are percentages 0-100; the organization rate is overwritten automatically by the quota check.
- `ORG-R13` User emails are unique case-insensitively and serve as the login identifier; deactivating a user (is_active false) is preferred over deletion.

**Stories:**
- `ORG-UC01` [P1] Owner creates an organization, invites members and creates a project with a DSN (ORG-R01, ORG-R03, ORG-R04, ORG-R05, ORG-R09)
  - Given a new organization, when the first user joins, then they become owner
  - Given a created project, when it is saved, then a ProjectKey exists and its DSN can authenticate ingest
- `ORG-UC02` [P1] Admin organizes members into teams and links teams to projects (ORG-R02, ORG-R07, ORG-R11)
  - Given an admin, when they create a team with members and attach a project, then members of the team gain scoped access to that project
  - Given is_accepting_events false, when an event arrives for any project of the org, then it is rejected with 429
- `ORG-UC03` [P2] Member creates an API token limited to read scopes for a script (ORG-R10)
  - Given a member, when they issue a token with project:read only, then write endpoints reject it while reads succeed

## uptime (UPT) - Uptime monitors that probe HTTP/TCP/SSL/heartbeat endpoints on an interval and debounce state transitions before alerting.
- **Monitor**: id, projectId, organizationId, environmentId, name, url, monitorType, interval, timeout, expectedStatus, expectedBody, confirmationThreshold, endpointId, cachedIsUp, cachedLastChange, cachedConsecutiveDown
- **MonitorCheck**: id, monitorId, organizationId, isUp, isChange, reason, responseTime, data
- **StatusPage**: id, organizationId, name, isPublic, monitors
- States Monitor: unknown -> up -> down -> up ; down requires confirmation_threshold consecutive failures, recovery is immediate
- `UPT-R01` A monitor has a type of Ping, GET, POST, TCP Port, SSL or Heartbeat; HTTP types require a valid URL while a Heartbeat monitor has no URL.
- `UPT-R02` Monitor interval is 1-86400 seconds (default 60), timeout is 1-60 seconds (default 20 when unset) and expected_status defaults to 200.
- `UPT-R03` confirmation_threshold (1-100, default 1) is the number of consecutive failed checks before the monitor is officially down; recovery to up happens on the first successful check.
- `UPT-R04` Every probe result is stored as a MonitorCheck with is_up, is_change, reason, response_time and optional failure facts; the raw result is kept even when the official state does not change.
- `UPT-R05` The consecutive-down counter is capped at the confirmation threshold so a long outage cannot overflow the column, and resets to 0 on any successful check.
- `UPT-R06` A monitor state change is recorded as is_change on the check and updates cached_last_change; notifications fire only when the official up/down state actually flips.
- `UPT-R07` A Heartbeat monitor generates an endpoint_id UUID on save that external services ping to signal liveness instead of being probed.
- `UPT-R08` A monitor's URL may omit the scheme; HTTP monitor types are validated as URLs while other types only require a non-empty value.
- `UPT-R09` Failure reasons are enumerated (timeout, wrong status, missing expected body, SSL error, network error, blocked private address) and human-readable text is assembled at read time, not stored.
- `UPT-R10` URL credentials in failure text are redacted before storage or display so secrets never leak into check data.
- `UPT-R11` Status pages are per-organization, optionally public, and list a chosen subset of monitors with their current state.
- `UPT-R12` The number of monitors per organization is capped (default 100 when billing is enabled without a plan override).

**Stories:**
- `UPT-UC01` [P1] Member creates an HTTP monitor and receives a down alert after N failed checks (UPT-R01, UPT-R02, UPT-R03, UPT-R04)
  - Given a GET monitor with confirmation_threshold 3, when two consecutive checks fail, then the monitor stays up and no notification is sent
  - Given the third consecutive failure, when the check is saved, then the monitor becomes down and a state change is recorded
- `UPT-UC02` [P1] Heartbeat monitor tracks a cron job via its endpoint (UPT-R07)
  - Given a Heartbeat monitor, when it is saved, then an endpoint_id exists that can be pinged to mark the job alive
- `UPT-UC03` [P2] Org publishes a public status page for selected monitors (UPT-R11)
  - Given a public status page with two monitors, when a visitor opens it without login, then they see both monitors and their current up/down state

## alerts (ALT) - Project alert rules that fire notifications when event counts cross thresholds or uptime monitors change state.
- **ProjectAlert**: id, projectId, name, timespanMinutes, quantity, uptime, environments
- **AlertRecipient**: id, alertId, recipientType, url, config, tagsToAdd
- **Notification**: id, projectAlertId, isSent, issues, created
- States Notification: created -> sent
- `ALT-R01` An event-count alert defines timespan_minutes and quantity; it fires when at least quantity events land on a single issue within that window.
- `ALT-R02` Only issues with status unresolved or resolved are alert candidates; ignored issues never alert.
- `ALT-R03` An alert scoped to environments only counts events whose environment tag is in the alert's environment list (bounded list size).
- `ALT-R04` Each issue notifies a given alert at most once; issues already linked to a notification of that alert are excluded from later evaluations.
- `ALT-R05` Setting the uptime flag on an alert makes it fire on uptime monitor state changes instead of event counts.
- `ALT-R06` Recipients are typed (email or webhook) and unique per (alert, recipient_type, url); email recipients are sent directly while others POST to the configured URL.
- `ALT-R07` A notification without configured recipients falls back to email delivery; with recipients, all are notified concurrently and one failing recipient does not block the others.
- `ALT-R08` When an issue reopens, pending notifications linking it are deleted so stale alerts do not linger.
- `ALT-R09` Users can subscribe or unsubscribe per project via UserProjectAlert, and subscribe_by_default controls whether new projects auto-subscribe them.
- `ALT-R10` Webhook payloads may carry extra tags_to_add and per-recipient config merged into the notification body.

**Stories:**
- `ALT-UC01` [P1] Member configures "15 events in 5 minutes" alert with an email recipient (ALT-R01, ALT-R02, ALT-R06, ALT-R07)
  - Given an alert of 15 events in 5 minutes, when an issue accumulates 15 events in the window, then a notification is created and emailed to recipients
  - Given an ignored issue crosses the threshold, when the alert runs, then no notification is created for it
- `ALT-UC02` [P2] Member routes alerts to a Slack-compatible webhook (ALT-R06, ALT-R10)
  - Given a webhook recipient with tags_to_add, when a notification fires, then the webhook POST includes the notification payload plus the extra tags

## releases (REL) - Releases and deploys that mark versions of a project and drive resolve-in-release issue semantics.
- **Release**: id, organizationId, version, ref, url, released, ownerId, repositoryId, commitCount, deployCount, data
- **ReleaseProject**: projectId, releaseId
- **Deploy**: id, releaseId, environment, url, dateStarted, dateFinished
- States Release: created -> deployed (via Deploy records)
- `REL-R01` A release version is unique per organization; the same version string can be shared by multiple projects through the ReleaseProject join.
- `REL-R02` Ingested events carrying a release version auto-create or attach to the matching release, recording it as the issue's first_release and last_release.
- `REL-R03` A deploy records an environment, optional url and start/finish timestamps against a release.
- `REL-R04` Resolving an issue in a specific release stores resolved_in_release; resolving "in next release" binds to the project's latest release at resolution time.
- `REL-R05` A new event whose release differs from resolved_in_release reopens the issue; an event on the same release leaves it resolved.
- `REL-R06` Release retention defaults to 365 days, longer than the 90-day event retention, so resolved_in_release references outlive the events.
- `REL-R07` Releases may link to a source repository and debug symbol bundles for stack trace symbolication.
- `REL-R08` Release fields commit_count and deploy_count are maintained counters; authors and last_deploy tracking are not implemented upstream.

**Stories:**
- `REL-UC01` [P1] Team ships version 2.0 and resolves issues fixed in it (REL-R01, REL-R02, REL-R04, REL-R05)
  - Given events tagged release 2.0, when they arrive, then a Release version 2.0 exists linked to the project
  - Given an issue resolved in release 2.0, when an event arrives still tagged 2.0, then it stays resolved; when tagged 2.1 it reopens
- `REL-UC02` [P2] Member records a deploy of a release to production (REL-R03)
  - Given release 2.0, when a deploy to environment production is recorded, then the deploy lists its url and timestamps

## Non-functional
- `NF01` Ingest throughput target is very high (project aims at 100M events); hot-path writes are batched and partitioned by organization.
- `NF02` Issue events, logs and uptime checks are stored in time-partitioned tables with per-type retention (events 90 days, uptime 90 days, releases 365 days by default).
- `NF03` All mutating API endpoints are scoped by organization and check role scopes per request; ingest endpoints authenticate by project DSN instead of session.
- `NF04` Ingest accepts compressed envelopes up to a 5 MB decompressed cap and deduplicates by client event id within a cache window.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d12f8ab on master of glitchtip/glitchtip-backend (GitLab); coverage is partial and focused on core product domains.
- `A02` The canonical repository is GitLab glitchtip/glitchtip-backend; github.com/glitchtip/glitchtip is only a profile placeholder repo.
- `A03` Quota-driven automatic throttling is described via event_throttle_rate fields; the Stripe metered-billing machinery behind it is out of scope.

## Constraints
- **team**: GlitchTip maintainers (GitLab-hosted open-source project)
- **deadline**: na: self-hosted community project without a delivery deadline
- **budget_monthly**: na: open-source project without paid infrastructure budget
- **infra_allowed**: ['PostgreSQL 18 with declarative partitioning', 'Valkey/Redis for cache and django-vtasks queues', 'S3-compatible object storage for artifacts', 'Docker Compose or Helm single/few-node deployment']
- **infra_forbidden**: ['Elasticsearch or OpenSearch as a required dependency', 'Kafka or external event bus for ingest', 'managed-only SaaS dependencies']

## Technical plan
- **backend**: Python 3.12+ Django 6 with django-ninja REST API under apps/ feature modules
- **database**: PostgreSQL 18 with declarative partitioning (organization HASH inside uuid7 time RANGE) via django-postgres-partition
- **cache_queue**: Valkey/Redis backing django-vcache and django-vtasks background work
- **ingest_runtime**: Rust extension (gt_rust / crates/gt-envelope) for streaming decompression of ingest bodies
- **storage**: django-storages backends (S3/Azure/GCS) for uploaded artifacts and attachments
- `D01` Accept Sentry-envelope-compatible ingest authenticated by project DSN keys instead of a proprietary protocol
  - because: EVT-R01 to EVT-R02 let stock Sentry SDKs ship events with zero integration work; the envelope item whitelist (EVT-R13) keeps the surface bounded
  - rejected: a GlitchTip-native ingest format or SDK requirement
  - accepted_loss: must track upstream Sentry wire-format quirks and maintain clean-room compatibility
  - revisit_when: Sentry changes envelope semantics in a way the item whitelist cannot absorb
- `D02` Store high-volume tables (issue events, uptime checks, logs) in Postgres declarative partitions keyed by organization and time, forbidding cross-organization scans
  - because: NF01/NF02 target very high ingest volume with per-type retention; constraints.infra_forbidden rules out Elasticsearch/OpenSearch and Kafka
  - rejected: Elasticsearch/OpenSearch indexing or a Kafka ingest pipeline
  - accepted_loss: every query must prune on organization_id and id range or it locks every leaf partition; this discipline is enforced by review, not the schema
  - revisit_when: query patterns emerge that cannot be expressed as pruned Postgres scans
- `D03` Decompress and frame ingest envelopes in a compiled Rust extension (gt_rust) with a hard streaming size cap
  - because: NF04 requires bounding decompressed bodies at 5 MB before they reach Python memory; a Rust streaming decoder prevents zip-bomb and recursion attacks
  - rejected: Python-side gzip/zlib decompression in Django middleware
  - accepted_loss: the ingest path has a hard dependency on a compiled extension with no pure-Python fallback
  - revisit_when: never expected; revisit only if the Rust toolchain becomes unmaintainable
- `D04` Run background work (alert evaluation, uptime probes, retention sweeps) on django-vtasks backed by Valkey rather than Celery
  - because: VTASKS_SCHEDULE elects a single scheduler cluster-wide, matching the single-runner semantics retention and probe loops need; Valkey is already the cache (constraints.infra_allowed)
  - rejected: Celery with a separate broker or an in-process thread pool
  - accepted_loss: manual aenqueue calls can race with scheduled runs; callers must guard idempotency themselves
  - revisit_when: task fan-out or priority queues outgrow vtasks

## Data model
- **Organization**: id, slug, name, isAcceptingEvents, eventThrottleRate, openMembership, scrubIpAddresses, meteredBillingEnabled, overageSpendCapCents, stripeCustomerId, isDeleted
- **OrganizationUser**: id, organizationId, userId, email, role
  - organizationId -> Organization (many-to-one)
- **Team**: id, slug, organizationId, members, projects
  - organizationId -> Organization (many-to-one)
- **Project**: id, slug, name, organizationId, platform, firstEvent, scrubIpAddresses, eventThrottleRate, scrubConfig, isDeleted
  - organizationId -> Organization (many-to-one)
- **Environment**: id, name, organizationId, projects, isHidden
  - organizationId -> Organization (many-to-one)
- **APIToken**: id, userId, label, token, scopes, created
- **ProjectKey**: id, projectId, publicKey, isActive, rateLimitCount, rateLimitWindow, name
  - projectId -> Project (many-to-one)
- **IngestEnvelope**: projectId, header, items, receivedAt
  - projectId -> Project (many-to-one)
- **ProcessingEvent**: projectId, organizationId, issueHash, title, level, transaction, metadata, eventData, tags, releaseId, uuid, received
  - projectId -> Project (many-to-one)
  - organizationId -> Organization (many-to-one)
  - releaseId -> Release (many-to-one)
- **Issue**: id, projectId, shortId, type, title, culprit, metadata, firstSeen, count, status, level, firstReleaseId, resolvedInReleaseId, assignedToOrgUserId, assignedToTeamId, isPublic, isDeleted
  - projectId -> Project (many-to-one)
  - firstReleaseId -> Release (many-to-one)
  - resolvedInReleaseId -> Release (many-to-one)
  - assignedToOrgUserId -> OrganizationUser (many-to-one)
  - assignedToTeamId -> Team (many-to-one)
- **IssueEvent**: id, issueId, projectId, organizationId, eventId, timestamp, level, title, transaction, data, tags, hashes, releaseId
  - issueId -> Issue (many-to-one)
  - projectId -> Project (many-to-one)
  - organizationId -> Organization (many-to-one)
  - releaseId -> Release (many-to-one)
- **Comment**: id, issueId, userId, text, created
  - issueId -> Issue (many-to-one)
- **UserReport**: id, projectId, issueId, eventId, name, email, comments
  - projectId -> Project (many-to-one)
  - issueId -> Issue (many-to-one)
- **Release**: id, organizationId, version, ref, url, released, ownerId, repositoryId, commitCount, deployCount, data
  - organizationId -> Organization (many-to-one)
- **ReleaseProject**: projectId, releaseId
  - projectId -> Project (many-to-one)
  - releaseId -> Release (many-to-one)
- **Deploy**: id, releaseId, environment, url, dateStarted, dateFinished
  - releaseId -> Release (many-to-one)
- **ProjectAlert**: id, projectId, name, timespanMinutes, quantity, uptime, environments
  - projectId -> Project (many-to-one)
- **AlertRecipient**: id, alertId, recipientType, url, config, tagsToAdd
  - alertId -> ProjectAlert (many-to-one)
- **Notification**: id, projectAlertId, isSent, issues, created
  - projectAlertId -> ProjectAlert (many-to-one)
- **Monitor**: id, projectId, organizationId, environmentId, name, url, monitorType, interval, timeout, expectedStatus, expectedBody, confirmationThreshold, endpointId, cachedIsUp, cachedLastChange, cachedConsecutiveDown
  - projectId -> Project (many-to-one)
  - organizationId -> Organization (many-to-one)
  - environmentId -> Environment (many-to-one)
- **MonitorCheck**: id, monitorId, organizationId, isUp, isChange, reason, responseTime, data
  - monitorId -> Monitor (many-to-one)
  - organizationId -> Organization (many-to-one)
- **StatusPage**: id, organizationId, name, isPublic, monitors
  - organizationId -> Organization (many-to-one)

## Contracts
- Contract `sentry_sdk_envelope_ingest` [http] sentry-compatible SDKs -> ingest (EVT-R01, EVT-R03, EVT-R05, EVT-R06, EVT-R07, EVT-R10, EVT-R11)
  - idempotency: client event ids are deduplicated within the cache window (EVT-R06); re-delivered envelopes are safely reprocessed
  - on_failure: throttled projects get 429 with Retry-After (EVT-R05); invalid DSN attempts are block-cached; oversized bodies get 413 (EVT-R07)
- Contract `alert_notification_delivery` [job] alerts -> email SMTP transport -> webhook endpoints (ALT-R01, ALT-R04, ALT-R06, ALT-R07, ALT-R08)
  - idempotency: each issue notifies a given alert at most once via linked notifications (ALT-R04)
  - on_failure: one failing recipient does not block the others; notifications fall back to email when no recipients are configured (ALT-R07)
- Contract `uptime_probe_cycle` [job] uptime -> monitored HTTP/TCP endpoints (UPT-R01, UPT-R03, UPT-R04, UPT-R06, UPT-R07, UPT-R09)
  - idempotency: probe results are stored per check; official state only flips after confirmation_threshold consecutive failures (UPT-R03, UPT-R06)
  - on_failure: failed checks are recorded with enumerated reasons (UPT-R09); heartbeat monitors rely on external pings instead of probes (UPT-R07)
- Contract `organization_api_management` [http] api clients (dashboard, scripts) -> organizations -> issues -> releases -> uptime (ORG-R03, ISS-R01, REL-R01, UPT-R01)
  - idempotency: na: REST mutations are naturally idempotent per request semantics

---
Gate status: OK
