# Spec (generated; do not edit)

**Open-source BI platform where teams connect data sources, write parameterized SQL queries, visualize results on dashboards and get alerted on scheduled executions.**  (size L)

**Users:** analyst: Organization member in the default or custom groups who creates, edits, executes and schedules queries and dashboards; admin: Organization member with admin permissions who manages users, groups, data sources, alert destinations and org settings; api_client: Caller authenticating with a user API key or an object-bound API key (e.g. public dashboard token); public_viewer: Anonymous visitor who opens a shared public dashboard link without logging in

**Scope:** query lifecycle: draft/publish states, parameterized mustache templates, validation against parameter schema, execution jobs, query result caching by hash and max_age; scheduled queries: interval/time/day-of-week schedules, failure backoff, schedule expiry and the scheduled queue; dashboards with widgets and visualizations, optimistic versioning, forking, favorites and public share links; data sources with encrypted options, group-based view-only grants, pause/resume, schema caching and per-type query runners; alerts with state machine (unknown/ok/triggered/test), rearm, mute and subscriptions to email or external destinations; users, groups, permissions, invitations, API keys, per-object access grants, organization settings and event logging

**Out of scope:** React frontend application, editor UI and visualization rendering internals; individual query runner implementations for each database/warehouse type; authentication protocol internals (SAML/OIDC/JWT/Google OAuth handshake details); query results worker infrastructure beyond the enqueue/dedup/lock contract; billing, cloud hosting and enterprise-only features

## queries (QUE) - Saved queries with mustache parameters, hash-deduplicated async execution, result caching, schedules, drafts, archiving, snippets and export.
- **Query**: id, org_id, data_source_id, name, query_text, query_hash, is_draft, is_archived, schedule, options, tags, api_key, version, user_id
- **QueryResult**: id, org_id, data_source_id, query_hash, query_text, data, runtime, retrieved_at
- **QuerySnippet**: id, org_id, trigger, snippet, description, user_id
- **Favorite**: id, org_id, object_type, object_id, user_id
- States Query: created -> draft -> published -> archived
- States QueryResult: stored -> cached -> expired | unused -> deleted
- `QUE-R01` Creating a query requires create_query permission and non-view-only access to the chosen data source, and the query is saved as a draft with a default TABLE visualization.
- `QUE-R02` A query is visible to a user only when one of the user's groups has a grant on the query's data source; admins bypass this check.
- `QUE-R03` Draft queries are listed and searchable only for their creator; other users never see them until published.
- `QUE-R04` Archiving a query clears its schedule, deletes every widget referencing its visualizations and deletes all its alerts.
- `QUE-R05` Editing a query requires edit_query permission plus modify rights (owner, admin or explicit modify grant) and returns conflict when the submitted version is stale.
- `QUE-R06` Parameter values are rendered into the query text via mustache templating and validated against the declared parameter schema before execution; invalid values abort the request.
- `QUE-R07` A parameterized query is unsafe for view-only or shared contexts when it declares free-text parameters or template placeholders missing from the schema.
- `QUE-R08` Query results are stored per query hash and data source; fetching results with max_age reuses a cached result younger than that age instead of re-executing.
- `QUE-R09` Executions sharing the same query hash and data source are serialized through a Redis lock; a duplicate execution attaches to the in-flight job.
- `QUE-R10` Scheduled queries run on the data source's scheduled queue with default parameter values and auto-limit applied; each consecutive failure adds 2^failures minutes of backoff.
- `QUE-R11` A schedule with an until date stops executing after that date, and the maintenance job clears expired schedules.
- `QUE-R12` The stored query hash incorporates the parameterized query text and whether auto-limit is applied, so different parameter values produce different result caches.
- `QUE-R13` Forking a query creates an owned copy named after the original including its visualizations, requiring non-view-only access to the data source.
- `QUE-R14` Query results are downloadable as JSON, CSV, TSV or XLSX with a filename derived from the query name sanitized of control characters.
- `QUE-R15` Query snippets are organization-scoped reusable SQL fragments with a unique trigger, editable only by their creator or an admin.

**Stories:**
- `QUE-UC01` [P1] Analyst writes and runs a parameterized query against a data source (QUE-R01, QUE-R06, QUE-R08, QUE-R09)
  - Given a user with create_query and data source access, when they save a query with a date parameter, then it is stored as a draft with default parameters
  - Given valid parameter values, when the query executes, then a job is enqueued and the result stored under the query hash
  - Given an invalid parameter value, when execution is attempted, then the request is rejected with an error naming the parameter
- `QUE-UC02` [P1] Analyst schedules a query to refresh periodically (QUE-R10, QUE-R11)
  - Given a published query with an interval schedule, when the refresh job runs past the interval, then the query is re-executed on the scheduled queue
  - Given a failing scheduled query, when it fails repeatedly, then subsequent runs are delayed by exponential backoff
  - Given a schedule whose until date passed, when maintenance runs, then the schedule is cleared and the query no longer refreshes
- `QUE-UC03` [P1] Viewer runs a shared dashboard query with safe parameters (QUE-R02, QUE-R05, QUE-R07)
  - Given a query using only validated parameter types, when a view-only user executes it, then execution is allowed
  - Given a query with a free-text parameter, when a view-only user tries to execute it, then execution is rejected as unsafe
  - Given a user whose groups lack access to the data source, when they request the query, then access is denied
- `QUE-UC04` [P2] Analyst exports and forks queries (QUE-R13, QUE-R14)
  - Given a query result, when the user requests CSV format, then a CSV file is returned with a sanitized filename
  - Given view access to a query, when a user forks it, then a new draft owned by them is created with copied visualizations
- `QUE-UC05` [P3] Team reuses SQL snippets (QUE-R15)
  - Given a snippet with trigger snippet-name, when a user with access lists snippets, then the org's snippets are returned
  - Given another user's snippet, when a non-admin tries to edit it, then the edit is rejected

## dashboards (DSH) - Dashboards composed of widgets bound to query visualizations, with drafts, optimistic versioning, forking, favorites and public share links.
- **Dashboard**: id, org_id, slug, name, user_id, is_draft, is_archived, dashboard_filters_enabled, version, tags, options
- **Widget**: id, dashboard_id, visualization_id, text, width, options
- **Visualization**: id, org_id, query_id, type, name, options
- **ApiKey**: id, org_id, object_type, object_id, api_key, active, created_by_id
- **Favorite**: id, org_id, object_type, object_id, user_id
- States Dashboard: created -> draft -> published -> archived
- States ApiKey: active -> deactivated
- `DSH-R01` Every dashboard belongs to an organization and gets a slug generated from its name with numeric suffixes until unique within the org.
- `DSH-R02` A dashboard is listed for a user only when the user owns it or at least one widget's query data source is granted to one of the user's groups.
- `DSH-R03` Draft dashboards are visible only to their creator; other users see them only after the draft flag is cleared.
- `DSH-R04` Widgets either embed a visualization of a query or carry free text; visualizations always belong to exactly one query.
- `DSH-R05` Updating a dashboard requires modify rights and a matching version; a stale version aborts with conflict.
- `DSH-R06` Deleting a dashboard archives it, keeping the record but removing it from listings and search.
- `DSH-R07` Forking a dashboard requires view access to every visualization's query and produces an owned copy with copied widgets.
- `DSH-R08` Sharing a dashboard publicly creates an ApiKey bound to the dashboard and returns a public URL; the owner or an admin performs the share.
- `DSH-R09` Revoking a share deactivates the dashboard's ApiKey so the public URL stops resolving.
- `DSH-R10` Public dashboards are served read-only to anonymous visitors unless the organization disables public URLs.
- `DSH-R11` Public and embedded access via an object ApiKey never exposes the underlying query's long-lived API key.
- `DSH-R12` Creating, updating and deleting widgets requires edit_dashboard permission plus modify rights on the dashboard.
- `DSH-R13` Favorites are unique per user, object type and object id for both queries and dashboards.
- `DSH-R14` View, edit, archive, fork and share actions on dashboards are recorded as events with actor and object id.

**Stories:**
- `DSH-UC01` [P1] Analyst builds a dashboard from query visualizations (DSH-R01, DSH-R04, DSH-R12)
  - Given a query with visualizations, when the analyst adds widgets to a new dashboard, then the dashboard is saved as a draft with a generated slug
  - Given edit rights on the dashboard, when a widget is resized or moved, then the dashboard layout is updated with version bump
- `DSH-UC02` [P1] Team publishes a dashboard for viewers (DSH-R02, DSH-R03, DSH-R05)
  - Given a draft dashboard, when the creator clears the draft flag, then members of the query's data source groups can list and open it
  - Given two editors editing simultaneously, when one submits a stale version, then the update is rejected with conflict
  - Given a user without access to any widget's data source, when they list dashboards, then the dashboard is absent
- `DSH-UC03` [P2] Owner shares a dashboard via public link (DSH-R08, DSH-R09, DSH-R10, DSH-R11)
  - Given an owned dashboard, when the owner activates sharing, then an ApiKey and public URL are returned
  - Given a visitor with the public URL, when public URLs are enabled, then the dashboard renders read-only without login
  - Given the owner revokes sharing, when the link is opened again, then access is denied
- `DSH-UC04` [P3] User forks a dashboard to customize it (DSH-R07)
  - Given view access to all queries in a dashboard, when a user forks it, then they get their own copy with the same widgets
  - Given a dashboard containing a query the user cannot view, when they try to fork, then the request is rejected

## datasources (DAT) - Data sources with encrypted options, group-based view-only grants, pause/resume, cached schema introspection and pluggable query runners.
- **DataSource**: id, org_id, name, type, options, queue_name, scheduled_queue_name, created_at
- **DataSourceGroup**: id, data_source_id, group_id, view_only
- States DataSource: active -> paused -> active | deleted
- `DAT-R01` A data source belongs to an organization, has a type selecting its query runner and stores its options encrypted at rest.
- `DAT-R02` Data source options are returned masked in API responses; secrets are only decrypted internally for connections.
- `DAT-R03` Each data source is granted to groups through DataSourceGroup rows carrying a view_only flag controlling read versus modify-level access.
- `DAT-R04` A newly created data source is automatically granted to the organization's default group.
- `DAT-R05` Pausing a data source blocks query execution and scheduled refresh with the recorded reason; resuming clears the pause.
- `DAT-R06` The introspected schema is cached per data source and can be force-refreshed; paused, blacklisted or disabled-org sources are skipped by the refresh job.
- `DAT-R07` Deleting a data source detaches its queries (clearing data source and latest result) and deletes all its stored query results.
- `DAT-R08` Creating, updating, deleting, pausing and testing data sources requires admin permission; listing requires list_data_sources.
- `DAT-R09` Users only see data sources granted to at least one of their groups, unless they are admin.
- `DAT-R10` Each data source routes ad-hoc executions to its queue_name and scheduled executions to its scheduled_queue_name.
- `DAT-R11` When the options contain an ssh_tunnel block, the query runner is wrapped with SSH tunnel connectivity.
- `DAT-R12` Ad-hoc query execution requires non-view-only access to the data source; view-only grants allow only safe parameterized queries.
- `DAT-R13` Unsupported or unknown data source types are rejected at creation; the type list is exposed to admins only.

**Stories:**
- `DAT-UC01` [P1] Admin registers a PostgreSQL data source for the team (DAT-R01, DAT-R04, DAT-R08, DAT-R13)
  - Given an admin, when they create a data source of a supported type with credentials, then it is stored encrypted and granted to the default group
  - Given a non-admin, when they try to create a data source, then the request is forbidden
- `DAT-UC02` [P1] Admin restricts a sensitive source to a group with view-only access (DAT-R03, DAT-R09, DAT-R12)
  - Given a data source granted view_only to a group, when a member runs a safe parameterized query, then execution is allowed
  - Given the same member and an unsafe free-text query, when they execute it, then execution is rejected
  - Given a user in no granted group, when they list data sources, then the source is absent
- `DAT-UC03` [P2] Admin pauses a failing data source (DAT-R05, DAT-R06)
  - Given a paused data source, when a user executes a query on it, then an error reports the pause reason
  - Given a paused data source, when the schema refresh job runs, then the source is skipped
- `DAT-UC04` [P3] Admin inspects and tests connectivity (DAT-R02, DAT-R08)
  - Given a stored data source, when an admin reads it, then option secrets appear masked
  - Given a test request, when connectivity fails, then the error is returned to the admin

## alerts (ALT) - Alerts bound to queries that evaluate the latest result against a threshold, transition through states and notify subscribers via email or external destinations.
- **Alert**: id, org_id, query_id, user_id, name, options, state, rearm, last_triggered_at
- **AlertSubscription**: id, user_id, alert_id, destination_id
- **NotificationDestination**: id, org_id, user_id, name, type, options
- States Alert: unknown -> ok | triggered | test
- `ALT-R01` An alert belongs to a query and stores options for column, operator, threshold, selector, rearm interval, mute flag and optional custom subject/body templates.
- `ALT-R02` After each execution of its query, the alert evaluates the latest result's first row or the max/min selector value against the threshold.
- `ALT-R03` A non-numeric compared value yields the unknown state; numeric comparisons use the configured operator and boolean values compare as lowercase strings.
- `ALT-R04` Subscribers are notified only when the state changes or when a triggered alert re-arms after its rearm interval elapsed.
- `ALT-R05` A transition from unknown directly to ok never notifies; muted alerts update state but never notify.
- `ALT-R06` Creating an alert requires view access to its query; updating, evaluating, muting or deleting requires admin or the alert owner.
- `ALT-R07` A subscription links a user to an alert, optionally through a notification destination; subscriptions are unique per destination and alert.
- `ALT-R08` A subscription without a destination notifies the subscriber's account email address.
- `ALT-R09` Notification destinations are organization-scoped, admin-managed integrations (email, Slack, webhook, PagerDuty and similar) with encrypted options.
- `ALT-R10` Alert listing is filtered by the groups granted on each alert's query data source.
- `ALT-R11` A failure delivering to one subscriber is logged and does not prevent notifying the remaining subscribers.
- `ALT-R12` Archiving a query deletes its alerts and their subscriptions cascade.
- `ALT-R13` Notification templates are rendered with mustache using alert name, status, condition, threshold and query result context.
- `ALT-R14` Manual evaluation and mute/unmute endpoints exist for the alert owner or an admin.
- `ALT-R15` Each subscription row records the subscribing user so notifications can be traced to a person.

**Stories:**
- `ALT-UC01` [P1] Analyst creates an alert on a scheduled query (ALT-R01, ALT-R02, ALT-R04, ALT-R06)
  - Given view access to a query, when the analyst creates an alert with column, operator and threshold, then the alert is stored in unknown state
  - Given a fresh result crossing the threshold, when the alert job runs, then the state becomes triggered and subscribers are notified
  - Given the state unchanged on the next run, when evaluation completes, then no notification is sent
- `ALT-UC02` [P1] Subscriber receives notifications by email or Slack (ALT-R07, ALT-R08, ALT-R09, ALT-R11)
  - Given an alert, when a user subscribes without a destination, then notifications go to their account email
  - Given a Slack destination, when the alert triggers, then the Slack webhook receives the rendered notification
  - Given one failing destination, when notification runs, then other subscribers still get notified
- `ALT-UC03` [P2] Owner mutes a noisy alert and re-arms it (ALT-R04, ALT-R05, ALT-R14)
  - Given a muted alert, when it triggers, then state updates but no notification is sent
  - Given a triggered alert with rearm set, when the rearm interval passes and the condition still holds, then subscribers are notified again
  - Given previous state unknown and new state ok, when evaluated, then no notification is sent

## identity (IDT) - Users, groups, permission sets, invitations, API keys, organization settings and the event log that records user actions.
- **User**: id, org_id, name, email, password_hash, group_ids, api_key, disabled_at, is_invitation_pending, is_email_verified
- **Group**: id, org_id, name, type, permissions
- **AccessPermission**: id, object_type, object_id, access_type, grantor_id, grantee_id
- **Organization**: id, name, slug, settings
- **Event**: id, org_id, user_id, action, object_type, object_id, additional_properties, created_at
- States User: invited -> active -> disabled | deleted
- States AccessPermission: granted -> revoked
- `IDT-R01` Users belong to an organization with a unique lowercased email per org and carry a personal API key for programmatic access.
- `IDT-R02` A user's effective permissions are the union of the permissions of all groups in their group_ids; the default group is always included.
- `IDT-R03` Builtin groups admin and default are created with the organization; admin grants admin and super_admin permissions while default grants the standard member set.
- `IDT-R04` Admins invite users by email; invited users start pending and activate by setting a password through the invite link.
- `IDT-R05` Disabled users cannot authenticate; an admin cannot disable or delete their own account.
- `IDT-R06` Only pending invitations can be deleted; activated users must be disabled instead of removed.
- `IDT-R07` Changing a password requires the current password; changing email marks it unverified and sends a verification email when mail is configured.
- `IDT-R08` Organization settings are admin-managed and include enabled auth methods, allowed domains, public URL disable flag, date/number formats and feature flags.
- `IDT-R09` AccessPermission grants view, modify or delete rights on a specific object between two users and is checked alongside group permissions.
- `IDT-R10` Object-bound API keys authenticate as an ApiUser tied to that object; user API keys authenticate as the owning user.
- `IDT-R11` Every request resolves the organization from the URL slug and all data access is filtered by that organization.
- `IDT-R12` Sensitive actions such as create, edit, view, execute, archive, search and share are recorded as Event rows with actor, action and object id.
- `IDT-R13` Group membership, group permissions and data source group grants are manageable only by admins.
- `IDT-R14` The user update endpoint is rate limited to 50 POST requests per hour per client.
- `IDT-R15` Anonymous visitors have no permissions; unauthenticated access is limited to public dashboard links and static assets.

**Stories:**
- `IDT-UC01` [P1] Admin onboards a new team member (IDT-R01, IDT-R02, IDT-R04, IDT-R13)
  - Given an admin, when they invite a user by email, then a pending user in the default group is created and an invite email sent
  - Given the invite link, when the invitee sets a name and password, then the user becomes active with default group permissions
  - Given a non-admin, when they try to change group membership, then the request is forbidden
- `IDT-UC02` [P1] Admin manages access when someone leaves (IDT-R05, IDT-R06)
  - Given an active user, when an admin disables them, then they can no longer authenticate
  - Given the admin's own account, when they try to disable or delete it, then the request is rejected
  - Given a pending invitation, when an admin deletes the user, then the record is removed
- `IDT-UC03` [P2] User authenticates via API key (IDT-R10, IDT-R12)
  - Given a user API key, when it is used on the API, then requests act as that user with their group permissions
  - Given an object API key for a public dashboard, when it is used, then access is limited to that dashboard's read-only data
  - Given an API call, when it succeeds, then an api_get event records the key label and file type
- `IDT-UC04` [P3] Admin configures organization settings (IDT-R08)
  - Given an admin, when they update org settings, then allowed auth methods, domains and formats are persisted per organization
  - Given a non-admin, when they read or update org settings, then access is forbidden

## Non-functional
- `NF01` All persisted entities are scoped to an organization and every query resolves the tenant from the request URL slug.
- `NF02` Data source options and notification destination options are encrypted at rest with Fernet and returned masked in API responses.
- `NF03` Identical query executions on the same data source are serialized through a Redis lock so only one job runs at a time.
- `NF04` Query execution is asynchronous via RQ queues; scheduled queries use a separate queue name per data source.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream getredash/redash at commit 4b6a2fad4c304960cc3a3c97d38184a86f6335fc on branch master, version 26.12.0-dev.
- `A02` Project is in maintenance mode upstream; the spec records current behavior including security fixes already merged.
- `A03` Coverage is partial and focuses on backend behavior; the React client, per-database query runners and auth protocol internals are out of scope.
- `A04` The legacy per-object AccessPermission grant feature is described as implemented even though it is gated behind a feature flag.

## Constraints
- **team**: Upstream open-source project; spec describes extracted upstream behavior, not a product being built
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['python', 'flask', 'postgresql', 'redis', 'rq-workers', 'react-frontend']
- **infra_forbidden**: ['managed-cloud-required']

## Technical plan
- **backend**: Python Flask + SQLAlchemy
- **metadata store**: PostgreSQL
- **query execution**: RQ workers on Redis, per-datasource queues
- **frontend**: React + webpack
- **query runners**: per-type adapters (postgres, mysql, bigquery, etc.)
- **scheduling**: RQ scheduled jobs for query refresh and alerts
- **auth**: session + API keys + Google OAuth optional
- `D01` Async query execution via RQ on Redis with query-hash dedup
  - because: QUE rules require hash-dedup and non-blocking runs; constraints.infra_allowed names rq-workers and redis
  - rejected: Synchronous in-request execution — timeouts kill long queries
  - accepted_loss: Result freshness depends on worker availability
  - revisit_when: Job volume outgrows single Redis queue
- `D02` Alerts evaluate scheduled query results against thresholds
  - because: ALT rules bind alerts to queries with rearm/mute semantics
  - rejected: Separate alerting engine (e.g. Prometheus) — out of scope for cataloged behavior
  - accepted_loss: Alert granularity limited to query results
  - revisit_when: Users need metric-level alerting
- `D03` Mustache-parameterized queries with safe substitution for viewers
  - because: QUE rules separate author params from viewer-safe params
  - rejected: Raw SQL from viewers — injection risk
  - accepted_loss: Parameter expressiveness limited to template vars
  - revisit_when: Parameter types need extension

## Data model
- **Alert**: id: uuid, org_id: uuid, query_id: uuid, user_id: uuid, name: number, options: json, state: string, rearm: number, last_triggered_at: timestamp
  - query_id -> Query (many-to-one)
  - user_id -> User (many-to-one)
  - alert_id -> AlertSubscription (one-to-many)
- **AlertSubscription**: id: uuid, user_id: uuid, alert_id: uuid, destination_id: uuid
  - user_id -> User (many-to-one)
  - alert_id -> Alert (many-to-one)
- **NotificationDestination**: id: uuid, org_id: uuid, user_id: uuid, name: number, type: string, options: json
  - user_id -> User (many-to-one)
- **Dashboard**: id: uuid, org_id: uuid, slug: string, name: number, user_id: uuid, is_draft: bool, is_archived: bool, dashboard_filters_enabled: bool, version: number, tags: json, options: json
  - user_id -> User (many-to-one)
  - dashboard_id -> Widget (one-to-many)
- **Widget**: id: uuid, dashboard_id: uuid, visualization_id: uuid, text: string, width: string, options: json
  - dashboard_id -> Dashboard (many-to-one)
  - visualization_id -> Visualization (many-to-one)
- **Visualization**: id: uuid, org_id: uuid, query_id: uuid, type: string, name: number, options: json
  - visualization_id -> Widget (one-to-many)
  - query_id -> Query (many-to-one)
- **ApiKey**: id: uuid, org_id: uuid, object_type: string, object_id: uuid, api_key: string, active: bool, created_by_id: uuid
- **Favorite**: id: uuid, object_id: uuid, object_type: string, org_id: uuid, user_id: uuid
  - user_id -> User (many-to-one)
- **DataSource**: id: uuid, org_id: uuid, name: number, type: string, options: json, queue_name: number, scheduled_queue_name: number, created_at: timestamp
  - data_source_id -> DataSourceGroup (one-to-many)
  - data_source_id -> Query (one-to-many)
  - data_source_id -> QueryResult (one-to-many)
- **DataSourceGroup**: id: uuid, data_source_id: uuid, group_id: uuid, view_only: string
  - data_source_id -> DataSource (many-to-one)
  - group_id -> Group (many-to-one)
- **User**: id: uuid, org_id: uuid, name: number, email: number, password_hash: string, group_ids: uuid[], api_key: string, disabled_at: timestamp, is_invitation_pending: bool, is_email_verified: bool
  - user_id -> Alert (one-to-many)
  - user_id -> AlertSubscription (one-to-many)
  - user_id -> NotificationDestination (one-to-many)
  - user_id -> Dashboard (one-to-many)
  - user_id -> Favorite (one-to-many)
  - user_id -> Event (one-to-many)
  - user_id -> Query (one-to-many)
  - user_id -> QuerySnippet (one-to-many)
- **Group**: id: uuid, org_id: uuid, name: number, type: string, permissions: number
  - group_id -> DataSourceGroup (one-to-many)
- **AccessPermission**: id: uuid, object_type: string, object_id: uuid, access_type: string, grantor_id: uuid, grantee_id: uuid
- **Organization**: id: uuid, name: number, slug: string, settings: json
- **Event**: id: uuid, org_id: uuid, user_id: uuid, action: string, object_type: string, object_id: uuid, additional_properties: string, created_at: timestamp
  - user_id -> User (many-to-one)
- **Query**: id: uuid, org_id: uuid, data_source_id: uuid, name: number, query_text: string, query_hash: string, is_draft: bool, is_archived: bool, schedule: string, options: json, tags: json, api_key: string, version: number, user_id: uuid
  - query_id -> Alert (one-to-many)
  - query_id -> Visualization (one-to-many)
  - data_source_id -> DataSource (many-to-one)
  - user_id -> User (many-to-one)
- **QueryResult**: id: uuid, org_id: uuid, data_source_id: uuid, query_hash: string, query_text: string, data: json, runtime: number, retrieved_at: timestamp
  - data_source_id -> DataSource (many-to-one)
- **QuerySnippet**: id: uuid, org_id: uuid, trigger: string, snippet: string, description: string, user_id: uuid
  - user_id -> User (many-to-one)

## Contracts
- Contract `query_execution` [job] ['queries'] -> datasources (QUE-R01, QUE-R04, QUE-R06, DAT-R05)
  - idempotency: dedup by query_hash per QUE rules
  - on_failure: result marked failed with error; retries per queue policy
- Contract `scheduled_refresh` [job] ['queries'] -> dashboards -> datasources (QUE-R07, QUE-R08, DSH-R05)
  - idempotency: schedule keyed by query id + interval
  - on_failure: missed run skipped; next tick proceeds per QUE rules
- Contract `alert_evaluation` [job] ['alerts'] -> queries -> datasources (ALT-R01, ALT-R02, ALT-R05, ALT-R07)
  - idempotency: state machine per alert prevents duplicate notifications
  - on_failure: evaluation error keeps prior state; logged per ALT rules
- Contract `alert_notification` [event] ['alerts'] -> notification-channels (ALT-R03, ALT-R04, ALT-R06, ALT-R08)
  - idempotency: notification per state transition only
  - on_failure: delivery retried by destination type; failures logged per ALT rules
- Contract `dashboard_view` [screen] ['dashboards', 'queries'] -> dashboard-viewers -> redash-users (DSH-R01, DSH-R04, DSH-R07, QUE-R10)
- Contract `identity_api` [http] ['identity'] -> redash-users -> api-clients (IDT-R01, IDT-R05, IDT-R10, IDT-R12)

---
Gate status: OK
