# Spec (generated; do not edit)

**Error monitoring platform that ingests events from SDKs over DSNs, groups them into issues, raises alerts and tracks releases.**  (size L)

**Users:** owner: Organization owner with full administrative control over org, members, projects and billing.; manager: Organization manager who administers projects, teams, members and integration settings.; member: Organization member who views issues, resolves and assigns them, and configures alerts within project permissions.; integrator: Client-side SDK or internal service account that pushes events through a project DSN.

**Scope:** event ingestion via DSN project keys, envelopes, normalization, quotas and drop reasons; grouping: fingerprint computation, custom fingerprints, grouphash variants and issue assignment; issue lifecycle: unresolved, resolved, ignored with regressions and resolution metadata; alert rules: conditions, filters, triggers, actions and notification fan-out; releases: version tracking, commits, suspect commits, first/last seen and resolved-in-release; quotas: org/project/key scoped quota configs, refill semantics and dropped-event accounting; organizations: orgs, teams, projects, members, roles, scopes and project keys

**Out of scope:** Relay proxy implementation details (sentry-relay is a separate repo); Snuba/Sentry event store query internals and Explore dashboards; UI/React frontend behavior and static assets; Seer AI agent workflows, chatbot and feedback products; Integrations (GitHub, Slack providers) beyond alert action plumbing; Billing plans, subscriptions and invoicing mechanics

## ingestion (ING) - Event intake via DSN project keys, envelopes, normalization, quota checks and drop reasons before grouping.
- **Event**: event_id, project, timestamp, platform, type, level, title, culprit, message, exception, stacktrace, fingerprint, release, environment, tags, contexts, size, received
- **ProjectKey**: public_key, secret_key, project, status, rate_limit_count, rate_limit_window
- **EventEnvelope**: envelope_id, headers, items, item_types
- States Event: received -> normalized -> grouped -> stored | dropped
- States ProjectKey: active -> inactive
- `ING-R01` Ingestion requires a DSN whose public key resolves to a project key belonging to an existing project.
- `ING-R02` A project key with inactive status rejects all incoming events until reactivated.
- `ING-R03` A project key may define rate_limit_count events per rate_limit_window seconds; exceeding it returns a 429 response.
- `ING-R04` An envelope carries a typed header plus a list of items, each with its own type such as event, attachment, check-in, feedback or session.
- `ING-R05` Each envelope item is validated and processed independently; a malformed item does not necessarily drop the whole envelope.
- `ING-R06` Inbound events are normalized before grouping: timestamps parsed to UTC, contexts and tags sanitized, missing event_id generated.
- `ING-R07` Event size is bounded; payloads exceeding plan or protocol limits are rejected or truncated with a recorded drop reason.
- `ING-R08` Quota checks run per data category at organization, project or key scope before an event is accepted.
- `ING-R09` An event counts against every matching quota simultaneously, not just the first one.
- `ING-R10` Events rejected by quota are dropped with a reason recorded in dropped-event statistics visible per project.
- `ING-R11` Non-error item types such as monitor check-ins and sessions create their own records instead of Groups.
- `ING-R12` Accepted error events are handed to the grouping pipeline asynchronously through the task broker.
- `ING-R13` Attachments are bounded by size limits and stored separately from the event payload.
- `ING-R14` Symbolication of stack traces happens asynchronously after acceptance using uploaded source maps or debug files.
- `ING-R15` Events whose release cannot be resolved to an existing Release are still accepted and tracked as unassociated.

**Stories:**
- `ING-UC01` [P1] SDK sends an error event through a DSN and it is accepted and grouped (ING-R01, ING-R06, ING-R12)
  - Given a valid DSN and a well-formed error payload, when the event is posted, then it is accepted and queued for grouping
  - Given an unknown public key, when an event is posted, then the request is rejected as unauthorized
- `ING-UC02` [P1] Over-quota project stops receiving events without crashing the client (ING-R08, ING-R10)
  - Given the org event quota is exhausted, when a new event arrives, then it is dropped and counted in dropped-event stats
  - Given the quota window refills, when the next event arrives, then it is accepted again
- `ING-UC03` [P2] Key owner throttles a noisy client with a per-key rate limit (ING-R03)
  - Given a key limited to 60 events per minute, when the 61st event arrives within the window, then the request returns 429
- `ING-UC04` [P2] Envelope batches mixed item types (ING-R04, ING-R05, ING-R11)
  - Given an envelope with event, attachment and check-in items, when processed, then each item reaches its own pipeline

## grouping (GRP) - Fingerprint computation and grouphash resolution that assigns incoming events to issues.
- **GroupHash**: hash, project, grouphash_metadata, group, variant
- **FingerprintRule**: match_condition, fingerprint_values, order, is_active
- **GroupingConfig**: config_id, enhancements, version
- States GroupHash: computed -> resolved -> associated | unmatched
- `GRP-R01` Grouping runs under a per-project grouping config identified by a versioned config id such as newstyle dated releases.
- `GRP-R02` For exception events the default fingerprint derives from the exception type and value plus normalized stack frames.
- `GRP-R03` For message events the fingerprint derives from the message template with parameters abstracted.
- `GRP-R04` An SDK-supplied fingerprint array overrides the computed fingerprint when present and non-empty.
- `GRP-R05` Project-level fingerprint rules match on tags or event attributes and force custom fingerprint values; earlier rules win.
- `GRP-R06` Enhancement rules normalize component values before hashing, for example marking in-app frames and flattening chained exceptions.
- `GRP-R07` Component values are parameterized so variable data such as UUIDs, hex strings and numbers collapse into placeholders.
- `GRP-R08` Several hash variants may be computed per event (checksum, component, custom) and each is checked for existing matches.
- `GRP-R09` The grouphash embeds the grouping config id, so upgrading the config version can produce different hashes and re-group events.
- `GRP-R10` Events whose hashes match no existing group create a new Group unless a fallback variant matches an older group.
- `GRP-R11` When primary grouping yields no usable components, a fallback variant still produces a deterministic hash so the event is not lost.
- `GRP-R12` GroupHash records map hashes to groups; environments are tracked per group but do not create separate groups.
- `GRP-R13` A resolved group can receive new events under the same grouphash without losing its resolution state.
- `GRP-R14` Grouping results are cached so repeat hashes resolve quickly during ingestion bursts.
- `GRP-R15` Events in different projects never share a group even when their fingerprint values are identical.

**Stories:**
- `GRP-UC01` [P1] New exception event creates a new issue (GRP-R01, GRP-R02, GRP-R10)
  - Given a project with default grouping config, when an exception event arrives, then a hash is computed and a new Group created
  - Given a second identical exception, when it arrives, then it is added to the same Group and times_seen increments
- `GRP-UC02` [P1] SDK custom fingerprint controls grouping (GRP-R04, GRP-R05)
  - Given an event with fingerprint ["{{ default }}", "checkout"], when grouped, then all events sharing it land in one group
  - Given a project fingerprint rule matching tag route, when an event has that tag, then the rule's values replace the default
- `GRP-UC03` [P2] Config upgrade re-groups previously seen errors (GRP-R09)
  - Given events grouped under newstyle:2024 config, when project upgrades to a newer config id, then new events may form new groups
- `GRP-UC04` [P3] Events without stack traces still get grouped deterministically (GRP-R11, GRP-R08)
  - Given a message event with no stack, when grouped, then the fallback variant yields a stable hash across identical messages

## issues (ISC) - Issue (Group) lifecycle, event aggregates, resolution, ignoring and regression handling.
- **Group**: id, project, short_id, status, substatus, level, platform, message, culprit, times_seen, first_seen, last_seen, first_release, resolved_at, is_public, assignee, priority
- **Event**: event_id, group, datetime, release, environment, tags, contexts, size
- **GroupHistory**: group, status, actor, release
- States Group: unresolved -> resolved -> unresolved | ignored
- `ISC-R01` Every aggregated issue is a Group belonging to exactly one project with a unique short_id within the project.
- `ISC-R02` Group status is one of unresolved, resolved or ignored; substatus refines the state (ongoing, escalating, regressed, forever).
- `ISC-R03` Resolving a group records resolved_at, the actor and optionally the release or commit that fixed it.
- `ISC-R04` Ignoring a group suppresses alerts until a condition is met: forever, until escalating, or until a user-defined condition.
- `ISC-R05` An ignored group can be un-ignored back to unresolved manually by an authorized member.
- `ISC-R06` When a new event arrives for a resolved group and its release is newer than the resolving release, the group becomes unresolved with substatus regressed.
- `ISC-R07` Events arriving within the regression race window (active_at close to last_seen) do not flip status back and forth.
- `ISC-R08` Each accepted event increments times_seen and updates last_seen; first_seen and first_release are immutable after creation.
- `ISC-R09` Groups track per-environment occurrences so the same issue can be resolved in one environment and open in another.
- `ISC-R10` Deleting a group is restricted to managers/owners and removes it and its events permanently.
- `ISC-R11` Issues can be assigned to a member or team, bookmarked and marked with priorities for triage.
- `ISC-R12` Group history records every status transition with actor and reason for audit.
- `ISC-R13` Muted/archived alerts do not re-fire for ignored groups until the ignore condition expires.
- `ISC-R14` An event older than the group's resolved_at does not count as a regression.
- `ISC-R15` Group search queries filter by status, substatus, level, release, environment and user-defined tags.

**Stories:**
- `ISC-UC01` [P1] Member resolves an issue after deploying a fix (ISC-R03, ISC-R12)
  - Given an unresolved group, when a member resolves it in release 1.2.3, then status becomes resolved with resolved_at set
  - Given the group resolved, when a history query runs, then a set_resolved_in_release entry exists
- `ISC-UC02` [P1] Regression detected when error recurs in newer release (ISC-R06, ISC-R07)
  - Given a group resolved in release 1.0, when an event arrives tagged release 1.1, then the group returns to unresolved with substatus regressed
  - Given an event with a release older than the resolving release, when it arrives, then the group stays resolved
- `ISC-UC03` [P2] Member silences a noisy issue temporarily (ISC-R04, ISC-R05)
  - Given an unresolved group, when ignored until escalating, then new events update counts but do not fire alerts
  - Given an ignored group, when manually un-ignored, then status returns to unresolved
- `ISC-UC04` [P2] Manager deletes a test issue created by mistake (ISC-R10)
  - Given a member tries to delete a group, when the request runs, then it is rejected for insufficient scope
  - Given a manager deletes a group, when done, then the group and its events are removed
- `ISC-UC05` [P3] Member triages the issue list (ISC-R11, ISC-R15)
  - Given several issues, when filtering by status unresolved and environment production, then only matching groups are listed

## alerts (ALT) - Issue alert rules made of conditions, filters and actions that fire notifications on matching events.
- **AlertRule**: id, project, environment, label, conditions, filters, actions, frequency, status, owner_user, owner_team, source
- **AlertRuleTrigger**: rule, group, status, last_triggered, count
- **AlertRuleFireHistory**: rule, group, status
- States AlertRule: active -> disabled
- States AlertRuleTrigger: inactive -> fired -> inactive
- `ALT-R01` An alert rule belongs to one project, optionally scoped to a single environment.
- `ALT-R02` A rule combines trigger conditions (when to consider firing), issue filters (when to suppress) and actions (what to notify).
- `ALT-R03` Trigger conditions include every event, first seen, regression, reappeared, event frequency, unique user count and priority thresholds.
- `ALT-R04` Rule match mode is either all conditions must pass or any single condition suffices.
- `ALT-R05` Issue filters suppress firing for matching issues, e.g. by age, assignee, level, release or tagged attributes.
- `ALT-R06` Actions deliver notifications through channels such as email, Slack, PagerDuty, webhook or issue-tracker tickets.
- `ALT-R07` Each rule has a frequency throttle in minutes (default 30) limiting how often it can fire for the same group.
- `ALT-R08` A rule can be owned by a user or a team, never both at once.
- `ALT-R09` Disabled rules keep their configuration but stop evaluating events.
- `ALT-R10` Rules sourced for internal products (e.g. cron monitors) are marked with a source so they are not user-editable.
- `ALT-R11` A trigger transitions to fired when conditions pass and filters do not suppress; it records the firing for history.
- `ALT-R12` Notification actions run asynchronously so rule evaluation never blocks event ingestion.
- `ALT-R13` Deleting a rule removes it and its triggers; project rule lists are cached briefly.
- `ALT-R14` Alert evaluation only runs for projects with at least one active rule.
- `ALT-R15` Rule updates validate that conditions and actions reference registered types for the project.

**Stories:**
- `ALT-UC01` [P1] Member creates a rule alerting on every new issue (ALT-R01, ALT-R02, ALT-R03, ALT-R06)
  - Given a project member, when creating a rule with condition first_seen and action email, then new first-seen groups trigger the action
  - Given the rule exists, when its frequency is 30 minutes, then repeat firings for the same group are throttled
- `ALT-UC02` [P1] Spike alert on event frequency (ALT-R03, ALT-R11)
  - Given a rule with event frequency above 100 per hour, when a group exceeds it, then the trigger fires once per frequency window
- `ALT-UC03` [P2] Filter suppresses known-noise issues (ALT-R05)
  - Given a filter matching level info, when an info-level issue would fire, then the trigger does not activate
- `ALT-UC04` [P2] Owner disables a noisy rule without deleting it (ALT-R09, ALT-R13)
  - Given an active rule, when disabled, then events stop evaluating it but the config remains

## releases (REL) - Release versions, commits and head commits that link deployments to issues and resolutions.
- **Release**: id, organization, version, ref, status, date_added, date_released, commit_count, projects
- **ReleaseHeadCommit**: release, repository, commit
- **Commit**: organization, repository, key, message, author
- **GroupRelease**: group, release, environment, date_added
- **GroupResolution**: group, release, type
- States Release: open -> archived
- `REL-R01` A release is identified by a version string within an organization and can be shared across projects.
- `REL-R02` Release status is open or archived; archived releases are excluded from default listings.
- `REL-R03` Attaching a release to a project creates a project association; the same version may serve several projects.
- `REL-R04` Commit refs of form "prev..head" are split into previous and head commits per repository.
- `REL-R05` Each repository in a release gets at most one head commit recorded in ReleaseHeadCommit.
- `REL-R06` Fetching commits resolves the range between the previous release head and current head asynchronously.
- `REL-R07` Commits are matched to authors by email so suspect-commit attribution can name a person.
- `REL-R08` Every event carrying a release version creates a GroupRelease association linking the group, release and environment.
- `REL-R09` Resolving a group in a release records a GroupResolution so later events can detect regressions.
- `REL-R10` Releases referenced as a group's first_release cannot be deleted; deletion raises an unsafe-deletion error.
- `REL-R11` Releases with health or session data cannot be deleted because data would be recreated from ingestion.
- `REL-R12` A release can be resolved in by commit or pull request, not only by version string.
- `REL-R13` Release ordering for "next release" comparisons uses date_released when set, else date_added.
- `REL-R14` Head commit refs referencing unknown repositories are rejected at association time.
- `REL-R15` Deploy markers and release metadata are stored separately so deployments can be tracked per environment.

**Stories:**
- `REL-UC01` [P1] CI creates a release and associates commits (REL-R01, REL-R04, REL-R05, REL-R06)
  - Given a release for version 2.0.0 with ref main, when commits are attached, then each repo gets a head commit
  - Given refs "abc123..def456", when parsed, then previous and head commits are recorded per repository
- `REL-UC02` [P1] Error event arrives tagged with a release (REL-R08, REL-R09)
  - Given an event with release 2.0.0, when grouped, then a GroupRelease row links group, release and environment
  - Given the group resolved in 1.9.0, when the 2.0.0 event arrives, then the group regresses
- `REL-UC03` [P2] Manager tries to delete a release still referenced by issues (REL-R10)
  - Given a release that is some group's first_release, when deletion is attempted, then it fails with an unsafe-deletion error
- `REL-UC04` [P2] Member resolves an issue by commit rather than release (REL-R12)
  - Given a resolved-in-commit resolution, when a later event arrives on a different commit, then regression rules evaluate against it
- `REL-UC05` [P3] Member browses releases filtered to a project (REL-R03, REL-R02)
  - Given several org releases, when listing for one project, then only associated releases appear

## quotas (QTA) - Quota configuration at organization, project and key scope that limits ingested data volume per category.
- **QuotaConfig**: scope, category, limit, window, refill, namespace
- **QuotaScope**: name
- **QuotaUsage**: scope_id, category, count, window_start, is_blocked
- States QuotaUsage: open -> limited -> open
- `QTA-R01` Quotas are scoped to organization, project or individual project key.
- `QTA-R02` Each quota applies to a data category such as errors, transactions, attachments, replays or monitor checks.
- `QTA-R03` An event is counted against every quota whose category and scope match, not only one.
- `QTA-R04` Quota windows refill on a fixed interval so usage counters reset periodically.
- `QTA-R05` When usage reaches the limit, subsequent matching events are dropped and counted as quota-exceeded.
- `QTA-R06` Dropped-by-quota events are recorded in statistics so users can see how much data was lost.
- `QTA-R07` Quota limits vary by plan tier and unset limits inherit the plan default rather than meaning unlimited.
- `QTA-R08` Some quotas support namespaces that subdivide a category, e.g. per-check-in-slug monitor quotas.
- `QTA-R09` Quota counters can be grouped by dimensions with a maximum cardinality cap to bound memory.
- `QTA-R10` Retention periods for stored event data are separate from ingestion quotas and expressed per category.
- `QTA-R11` Abuse quotas exist as hard ceilings independent of the purchased plan, protecting shared infrastructure.
- `QTA-R12` When several quotas match an event, the strictest effective limit governs acceptance.
- `QTA-R13` Quota state is eventually consistent across cells; brief over-admission during refill races is tolerated.
- `QTA-R14` Monitor check-in quotas track slug and environment dimensions separately from error quotas.
- `QTA-R15` Quota configuration changes take effect on the next ingestion check without redeploy.

**Stories:**
- `QTA-UC01` [P1] Organization hits monthly error quota and events start dropping (QTA-R05, QTA-R06, QTA-R12)
  - Given the org error quota is exhausted, when new error events arrive, then they are dropped and counted
  - Given the quota window resets, when the next event arrives, then it is accepted again
- `QTA-UC02` [P2] Project key throttles a runaway client (QTA-R01, QTA-R03)
  - Given a key-level quota of 1000 events/hour, when exceeded, then only that key's events drop
  - Given the project quota is also exhausted, when an event arrives, then it drops for the stricter scope
- `QTA-UC04` [P2] Monitor check-ins tracked under their own quota (QTA-R08, QTA-R14)
  - Given check-in quota per slug, when one monitor slug is noisy, then only its check-ins drop
- `QTA-UC03` [P3] Owner reviews dropped-event volume per project (QTA-R06)
  - Given dropped events exist, when viewing project stats, then quota-exceeded counts are shown by category

## organizations (ORG) - Organizations, teams, projects, members, roles and API scopes that structure access in Sentry.
- **Organization**: id, slug, name, status, date_created, require_2fa, allowed_domains
- **Team**: id, organization, slug, name
- **Project**: id, organization, slug, name, platform, status, first_event
- **OrganizationMember**: organization, user, role, is_active
- **TeamMember**: team, organization_member, role
- **ApiToken**: organization, scopes, token_last_characters
- States Organization: active -> suspended
- States Project: active -> pending_deletion | deleted
- `ORG-R01` An organization is identified by a unique slug and holds teams, projects, members and releases.
- `ORG-R02` Organization roles (owner, manager, member, billing, viewer variants) are ordered; higher roles manage lower ones.
- `ORG-R03` Each organization member has exactly one org role and can belong to multiple teams with team-level roles.
- `ORG-R04` A project belongs to one organization and has a slug unique within that organization.
- `ORG-R05` Projects are created with a platform and receive a DSN public key for ingestion.
- `ORG-R06` Teams group projects and members; a member's effective access is the union of org role and team roles.
- `ORG-R07` API tokens carry explicit scopes like org:read, project:write or alerts:write; broader scopes imply narrower ones.
- `ORG-R08` Token scopes are checked per endpoint method, so read-only tokens cannot perform writes.
- `ORG-R09` Member invitations create pending memberships that activate on acceptance.
- `ORG-R10` Removing a member revokes their org membership and team memberships.
- `ORG-R11` Organizations can require two-factor authentication for members.
- `ORG-R12` Domain restrictions can limit which email domains may join an organization.
- `ORG-R13` Project keys inherit project permissions; deleting a project deactivates its keys.
- `ORG-R14` Role changes are recorded in the audit log with actor and target.
- `ORG-R15` Only owners can transfer ownership or delete the organization.

**Stories:**
- `ORG-UC01` [P1] Owner creates an organization and invites members (ORG-R01, ORG-R03, ORG-R09)
  - Given an owner, when creating an org and inviting a member, then a pending membership is created
  - Given the invitee accepts, when activated, then they appear as org member with assigned role
- `ORG-UC02` [P1] Manager creates a project and gets its DSN (ORG-R04, ORG-R05)
  - Given a manager, when creating a project, then a project with slug and platform exists
  - Given the project exists, when requesting keys, then a DSN public key is issued for ingestion
- `ORG-UC03` [P2] Member uses an API token with limited scopes (ORG-R07, ORG-R08)
  - Given a token with org:read, when calling a write endpoint, then the request is rejected
  - Given a token with project:write, when updating project settings, then the call succeeds
- `ORG-UC04` [P2] Owner enforces security policies (ORG-R11, ORG-R12)
  - Given require_2fa enabled, when a member without 2FA logs in, then access is restricted
  - Given allowed_domains set, when a user outside the domains joins, then the invite is rejected
- `ORG-UC05` [P3] Manager reorganizes teams (ORG-R06, ORG-R10)
  - Given a member in team A, when moved to team B, then team A membership is removed

## Non-functional
- `NF01` Ingested payloads have hard size limits enforced before persistence; oversized payloads are rejected with a recorded drop reason.
- `NF02` Group and project rule lookups are cached with short TTLs so ingestion hot paths do not hit the database per event.
- `NF03` Quota and rate-limit checks run before acceptance so rejected events never reach grouping or storage.
- `NF04` Failed event processing retries through the task broker instead of losing the event synchronously.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream getsentry/sentry at commit a6e72b79c88eb3568fde2af75b319c3fb560af80 on branch master.
- `A02` Coverage focuses on core event/grouping/issue/alert/release/quota/org domains; peripheral products (Uptime, Profiling, Replay products) are out of scope.
- `A03` Hybrid-cloud cell/control silo placement is treated as an infrastructure detail; rules describe business behavior.

## Constraints
- **team**: getsentry/sentry open-source community (Functional Software / Sentry); hosted sentry.io is a separate offering
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget for core error monitoring
- **infra_allowed**: ['Python 3 + Django runtime', 'PostgreSQL database', 'Redis for cache and queues', 'Kafka-compatible event streaming', 'Snuba/ClickHouse event store', 'taskbroker workers and Docker-based self-hosted deployment']
- **infra_forbidden**: ['proprietary SaaS required for core event ingestion', 'single-node deployment without the async pipeline services']

## Technical plan
- **backend**: Python Django monolith (src/sentry) serving REST APIs, ingestion endpoints and admin
- **frontend**: React/TypeScript SPA (static/app) built with Rsbuild, served by the Django app
- **datastore**: PostgreSQL via Django ORM for org/project/group metadata; Snuba over ClickHouse for event storage
- **streaming**: Kafka topics (events, transactions, attachments, outcomes) via confluent-kafka and sentry-kafka-schemas
- **queue**: taskbroker gRPC workers for async event processing plus Redis for cache and digests
- **ingest_edge**: sentry-relay (separate repo) as the DSN-facing proxy that normalizes and enqueues envelopes
- `D01` Buffer accepted events on Kafka topics consumed by workers that run grouping and persistence
  - because: constraints: infra_allowed includes Kafka-compatible event streaming; NF04 requires failed processing to retry through the task broker rather than lose events synchronously
  - rejected: Synchronous grouping and storage inside the ingestion request
  - accepted_loss: Event visibility is eventually consistent and depends on consumer lag
  - revisit_when: Upstream replaces Kafka or moves grouping into the ingest path
- `D02` Check quotas and rate limits before accepting an event so rejected payloads never reach grouping or storage
  - because: NF03 and ING-R08/R09/R10: quota checks run per category at org, project or key scope and drops are recorded with reasons
  - rejected: Accept-then-throttle, which would waste pipeline capacity on dropped events
  - accepted_loss: Quota counters must be checked on the hot path, adding latency and a consistency trade-off (QTA-R13)
  - revisit_when: Upstream moves enforcement downstream of acceptance
- `D03` Keep organizations, teams, projects, members and keys in PostgreSQL while events live in the Snuba/ClickHouse store
  - because: Upstream splits relational metadata (Django ORM) from high-volume event data queried through snuba-sdk; ORG-R01..R15 describe the relational model
  - rejected: Storing everything in one database
  - accepted_loss: Cross-domain queries must join Postgres metadata with Snuba event data
  - revisit_when: Upstream consolidates storage or replaces Snuba
- `D04` Run alert rule evaluation and notification fan-out asynchronously so ingestion never blocks
  - because: ALT-R12: notification actions run asynchronously; ALT-R07 frequency throttles repeat firings per group
  - rejected: Evaluating and delivering alerts inline during event processing
  - accepted_loss: Alert delivery latency depends on worker throughput
  - revisit_when: Upstream makes alert evaluation synchronous or changes the throttle model

## Data model
- **Organization**: id, slug, name, status, date_created, require_2fa, allowed_domains
  - organization -> Team (one-to-many)
  - organization -> Project (one-to-many)
  - organization -> OrganizationMember (one-to-many)
  - organization -> Release (one-to-many)
  - organization -> ApiToken (one-to-many)
- **Team**: id, organization, slug, name
  - organization -> Organization (many-to-one)
  - team -> TeamMember (one-to-many)
- **Project**: id, organization, slug, name, platform, status, first_event
  - organization -> Organization (many-to-one)
  - project -> ProjectKey (one-to-many)
  - project -> Group (one-to-many)
  - project -> AlertRule (one-to-many)
- **OrganizationMember**: organization, user, role, is_active
  - organization -> Organization (many-to-one)
  - organization_member -> TeamMember (one-to-many)
- **TeamMember**: team, organization_member, role
  - team -> Team (many-to-one)
  - organization_member -> OrganizationMember (many-to-one)
- **ApiToken**: organization, scopes, token_last_characters
  - organization -> Organization (many-to-one)
- **ProjectKey**: public_key, secret_key, project, status, rate_limit_count, rate_limit_window
  - project -> Project (many-to-one)
  - project -> Event (one-to-many)
- **EventEnvelope**: envelope_id, headers, items, item_types
  - items -> Event (one-to-many)
- **Event**: event_id, project, group, timestamp, datetime, platform, type, level, title, culprit, message, exception, stacktrace, fingerprint, release, environment, tags, contexts, size, received
  - project -> Project (many-to-one)
  - group -> Group (many-to-one)
  - release -> Release (many-to-one)
- **GroupingConfig**: config_id, enhancements, version
  - grouphash_metadata -> GroupHash (one-to-many)
- **FingerprintRule**: match_condition, fingerprint_values, order, is_active
- **GroupHash**: hash, project, grouphash_metadata, group, variant
  - project -> Project (many-to-one)
  - group -> Group (many-to-one)
- **Group**: id, project, short_id, status, substatus, level, platform, message, culprit, times_seen, first_seen, last_seen, first_release, resolved_at, is_public, assignee, priority
  - project -> Project (many-to-one)
  - first_release -> Release (many-to-one)
  - group -> GroupHistory (one-to-many)
  - group -> AlertRuleTrigger (one-to-many)
  - group -> GroupRelease (one-to-many)
  - group -> GroupResolution (one-to-many)
- **GroupHistory**: group, status, actor, release
  - group -> Group (many-to-one)
- **AlertRule**: id, project, environment, label, conditions, filters, actions, frequency, status, owner_user, owner_team, source
  - project -> Project (many-to-one)
  - owner_team -> Team (many-to-one)
  - rule -> AlertRuleTrigger (one-to-many)
- **AlertRuleTrigger**: rule, group, status, last_triggered, count
  - rule -> AlertRule (many-to-one)
  - group -> Group (many-to-one)
- **AlertRuleFireHistory**: rule, group, status
  - rule -> AlertRule (many-to-one)
  - group -> Group (many-to-one)
- **Release**: id, organization, version, ref, status, date_added, date_released, commit_count, projects
  - organization -> Organization (many-to-one)
  - release -> ReleaseHeadCommit (one-to-many)
  - release -> GroupRelease (one-to-many)
  - release -> GroupResolution (one-to-many)
- **ReleaseHeadCommit**: release, repository, commit
  - release -> Release (many-to-one)
  - commit -> Commit (many-to-one)
- **Commit**: organization, repository, key, message, author
  - organization -> Organization (many-to-one)
- **GroupRelease**: group, release, environment, date_added
  - group -> Group (many-to-one)
  - release -> Release (many-to-one)
- **GroupResolution**: group, release, type
  - group -> Group (many-to-one)
  - release -> Release (many-to-one)
- **QuotaScope**: name
- **QuotaConfig**: scope, category, limit, window, refill, namespace
  - scope -> QuotaScope (many-to-one)
  - scope_id -> QuotaUsage (one-to-many)
- **QuotaUsage**: scope_id, category, count, window_start, is_blocked
  - scope_id -> QuotaScope (many-to-one)

## Contracts
- Contract `envelope_ingest` [http] ingestion -> sentry_sdks -> sentry_relay (ING-R01, ING-R02, ING-R04, ING-R05, ING-R06, ING-R07, ING-R11, ING-R13, ING-R15)
  - idempotency: Each envelope item is validated and processed independently; missing event_id is generated during normalization (ING-R05, ING-R06)
- Contract `quota_gate` [http] quotas -> ingestion (QTA-R01, QTA-R02, QTA-R03, QTA-R04, QTA-R05, QTA-R06, QTA-R07, QTA-R08, QTA-R11, QTA-R12, QTA-R15, ING-R08, ING-R09, ING-R10)
  - idempotency: An event counts against every matching quota; the strictest effective limit governs acceptance (QTA-R03, QTA-R12)
- Contract `grouping_pipeline` [queue] ingestion -> grouping -> issues (ING-R12, GRP-R01, GRP-R02, GRP-R04, GRP-R05, GRP-R08, GRP-R10, GRP-R11, GRP-R13, GRP-R14, ISC-R08)
  - idempotency: GroupHash records map hashes to groups and grouphash embeds the grouping config id, making regrouping deterministic per config version (GRP-R09, GRP-R12)
  - on_failure: Accepted events are handed to grouping asynchronously through the task broker; failures retry per NF04 instead of dropping the event
- Contract `issue_lifecycle` [event] issues -> alerts -> releases (ISC-R02, ISC-R03, ISC-R04, ISC-R05, ISC-R06, ISC-R07, ISC-R08, ISC-R12, ISC-R14, REL-R08, REL-R09)
  - idempotency: Status transitions are recorded in GroupHistory with actor and reason; regression detection uses resolved release and race windows (ISC-R03, ISC-R06, ISC-R07, ISC-R12)
  - on_failure: Event processing retries through the task broker per NF04; group state remains consistent because transitions are recorded atomically
- Contract `alert_delivery` [event] alerts -> email_channel -> slack_workspace -> pagerduty_service -> webhook_endpoint (ALT-R02, ALT-R06, ALT-R07, ALT-R11, ALT-R12, ALT-R15)
  - idempotency: Each rule has a frequency throttle in minutes limiting how often it can fire for the same group (ALT-R07)
  - on_failure: Notification actions run asynchronously so rule evaluation never blocks ingestion (ALT-R12); failures retry through the task broker per NF04
- Contract `release_association` [http] releases -> ingestion -> issues (REL-R01, REL-R03, REL-R04, REL-R05, REL-R08, REL-R09, REL-R10, REL-R12, REL-R13, REL-R14, REL-R15, ING-R15)
  - idempotency: Every event carrying a release version creates a GroupRelease association; releases referenced as first_release cannot be deleted (REL-R08, REL-R10)
- Contract `symbolication` [job] ingestion -> symbolicator (ING-R13, ING-R14)
  - idempotency: Symbolication runs asynchronously after acceptance using uploaded source maps or debug files (ING-R14)
  - on_failure: Failures retry through the task broker per NF04; the unsymbolicated stack trace remains on the event
- Contract `org_api` [http] organizations -> api_clients (ORG-R01, ORG-R02, ORG-R03, ORG-R04, ORG-R06, ORG-R07, ORG-R08, ORG-R09, ORG-R10, ORG-R11, ORG-R12, ORG-R13, ORG-R14, ORG-R15)
  - idempotency: API tokens carry explicit scopes checked per endpoint method; broader scopes imply narrower ones (ORG-R07, ORG-R08)

---
Gate status: OK
