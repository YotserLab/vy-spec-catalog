# Spec (generated; do not edit)

**Open-source observability platform that ingests OTLP telemetry (traces, metrics, logs) into ClickHouse and provides query, dashboards, alerting and access control for engineering teams.**  (size L)

**Users:** org_admin: Organization administrator who manages users, roles, SSO, alert channels and organization settings; editor: Team member who can create and edit dashboards, alert rules and queries but not manage access; viewer: Read-only member who can run queries and view dashboards and alerts; service_account: Machine identity (API key / PAT) used by CI and automation to query data and manage resources via the API; ingested_service: Instrumented application or collector that ships OTLP traces, metrics and logs into the platform

**Scope:** Telemetry data model: spans, traces, metrics and logs with attributes, resource attributes and exemplars; Query layer: builder queries and PromQL over ClickHouse covering metrics, traces and logs signals; Alert rules: threshold, PromQL and anomaly rule types with evaluation windows and firing states; Alert delivery: notification settings, org-level routing policies, alertmanager routes and notification channels; Dashboards: Perses-based v2 dashboards with panels, variables, layouts, tags and public sharing; Access control: organizations, users, roles, service accounts and OpenFGA-backed authorization

**Out of scope:** SigNoz Otel Collector pipeline processors and receiver internals (separate repository); Frontend Vue component implementation details; Enterprise-only modules (anomaly detection internals, licensing enforcement, zeus) beyond their community-visible contracts; Log pipelines, span metrics generation and infra monitoring specifics; Raw data export scheduling internals

## query (QUY) - Telemetry query engine: builder queries and PromQL over ClickHouse for metrics, traces and logs signals with filters, aggregation, grouping and post-processing.
- **BuilderQuery**: signal, filter, aggregations, group_by, order_by, limit, step_interval, disabled
- **QueryRangeRequest**: start, end, request_type, composite_query, variables
- **QueryResult**: type, series, rows, total
- States QueryRangeRequest: received -> executing -> rendered
- `QUY-R01` Builder queries target one of three signals - metrics, traces or logs - and each signal has its own filter grammar and aggregation set.
- `QUY-R02` A request carries a start and end timestamp; time-series queries additionally require a step interval that bounds bucket granularity.
- `QUY-R03` Filters use a comparison syntax over attributes such as service.name, severity_text or http status, combined with AND/OR and functions like CONTAINS, LIKE, IN and search().
- `QUY-R04` Aggregations include count, avg, sum, min, max, p50/p75/p90/p95/p99 percentiles and rate, and can be combined with group_by attribute keys.
- `QUY-R05` Results can be post-processed with reduceTo (sum, avg, max, min, count, percentile) and math expressions across series before rendering.
- `QUY-R06` Result types include time_series, scalar, table and heatmap; the heatmap accumulates span duration distributions client-side.
- `QUY-R07` A composite query runs multiple builder or PromQL queries in one request and returns each panel's result independently.
- `QUY-R08` PromQL queries are supported for metrics and are translated server-side while builder queries compile to ClickHouse SQL.
- `QUY-R09` Queries are scoped to the caller's organization and time range; unbounded or excessive ranges are clamped by configured limits.
- `QUY-R10` Order by and limit apply to table and list results so callers can page through spans or log records deterministically.
- `QUY-R11` Dashboard variables are substituted into query filters at render time so one dashboard serves many filtered views.

**Stories:**
- `QUY-UC01` [P1] Viewer graphs request rate per service over the last hour (QUY-R01, QUY-R02, QUY-R04, QUY-R06)
  - Given a metrics builder query grouping by service.name, when run over a 1h range, then the response returns one time series per service
- `QUY-UC02` [P1] Editor lists error spans for a service (QUY-R01, QUY-R03, QUY-R10)
  - Given a traces query filtering status_code_string = Error and service.name, when run, then matching spans return ordered with a limit
- `QUY-UC03` [P2] Dashboard reuses one panel definition across variable values (QUY-R07, QUY-R11)
  - Given a dashboard variable for environment, when the user selects prod, then every panel query is re-evaluated with the filtered value

## alert-rules (ALT) - Alert rule model: threshold, PromQL and anomaly evaluation strategies, signal coverage, evaluation windows, states and notification binding.
- **AlertRule**: alert_name, alert_type, rule_type, rule_condition, evaluation, notification_settings, labels, annotations, disabled
- **RuleCondition**: query, thresholds, formula, disabled
- **EvaluationEnvelope**: kind, eval_window, frequency, schedule, timezone
- States AlertRule: active -> disabled -> active
- `ALT-R01` Alert types cover metrics, traces, logs, exceptions and AI traces; each type evaluates queries against its signal.
- `ALT-R02` Rule types are threshold_rule (compare query result to thresholds), promql_rule (evaluate PromQL) and anomaly_rule (deviation scoring); promql queries force promql_rule.
- `ALT-R03` Evaluation windows are either rolling (evalWindow plus frequency) or cumulative (cron-like schedule with timezone and frequency).
- `ALT-R04` A disabled rule is neither evaluated nor notified; the flag pauses it without deleting history.
- `ALT-R05` Rule state is one of inactive, pending, recovering, firing, nodata or disabled; nodata fires when the query returns no data and no-data handling applies.
- `ALT-R06` Thresholds define the comparison (above, below, equal, outside bounds) per series and can carry per-threshold notification channel overrides.
- `ALT-R07` Labels and annotations on a rule are attached to every generated alert; values may use Go templates over labels and the evaluated value.
- `ALT-R08` notificationSettings controls groupBy labels, re-notification interval and states, a grace period for new groups and whether org routing policies replace direct channels.
- `ALT-R09` Rules are namespaced by organization; every rule read, write and evaluation is scoped by org_id.
- `ALT-R10` A test notification endpoint evaluates a rule once without persisting alerts, returning the count of series that would have fired.
- `ALT-R11` Rules can be cloned server-side, producing a new name suffixed to avoid collisions.

**Stories:**
- `ALT-UC01` [P1] Editor creates a threshold alert on p99 latency (ALT-R01, ALT-R02, ALT-R05, ALT-R06)
  - Given a traces query computing p99 duration grouped by service, when it exceeds the threshold, then an alert enters firing for that service
- `ALT-UC02` [P1] Editor pauses a noisy rule during maintenance (ALT-R04)
  - Given a disabled rule, when the evaluator runs, then it produces no alerts and sends no notifications
- `ALT-UC03` [P2] Admin re-notifies only for firing alerts every 4 hours (ALT-R08)
  - Given renotify enabled with interval 4h and states [firing], when an alert stays firing, then notifications repeat every 4 hours until it resolves

## alert-delivery (DEL) - Alert delivery pipeline: notification channels, org-level routing policies, alertmanager route tree with matchers, grouping and silences.
- **NotificationChannel**: name, display_name, kind, config
- **NotificationPolicy**: name, filters, receiver, group_by, group_wait, group_interval, repeat_interval
- **AlertRoute**: matchers, receiver, continue, group_by
- **Silence**: matchers, starts_at, ends_at, created_by
- States NotificationChannel: configured -> tested -> active -> disabled
- `DEL-R01` Channel kinds are slack, email, webhook, pagerduty, opsgenie, msteams, googlechat, jira, jsmops, incidentio and telegram; each kind has its own config spec.
- `DEL-R02` A channel has an immutable DNS-1123 name plus a displayName; rules and policies reference displayName while name is the storage identifier.
- `DEL-R03` Channel configs embed provider credentials (tokens, webhooks, SMTP) and are write-only in list responses; test sends a sample notification before relying on the channel.
- `DEL-R04` When a rule sets usePolicy, alerts route through the organization's notification policies; otherwise they go to channels named on thresholds or notification settings.
- `DEL-R05` Notification policies match alerts by label filters and assign a receiver channel plus grouping and timing parameters.
- `DEL-R06` The alertmanager route tree evaluates matchers top-down, supports continue to fan out to multiple receivers and applies group_wait, group_interval and repeat_interval per route.
- `DEL-R07` Alerts sharing the same group_by label values are batched into one notification; different values produce separate notifications.
- `DEL-R08` Silences suppress notifications for alerts matching their matchers between startsAt and endsAt, created by a user identity.
- `DEL-R09` Inhibition rules mute one alert while another matching alert fires, preventing duplicate noise for correlated conditions.
- `DEL-R10` Routing and channel configuration are organization-scoped; every policy and silence is filtered by org_id.
- `DEL-R11` Templates render alert notifications with labels, annotations, values and threshold names using Go template syntax.

**Stories:**
- `DEL-UC01` [P1] Admin routes critical alerts to PagerDuty and warnings to Slack (DEL-R04, DEL-R05, DEL-R06)
  - Given a policy matching severity=critical to pagerduty, when an alert fires, then only that channel receives it with the configured timing
- `DEL-UC02` [P2] On-call silences a planned maintenance alert (DEL-R08)
  - Given a silence matching service.name=checkout for 2h, when the alert fires, then no notification is sent until the silence expires

## dashboards (DSH) - Perses-based dashboards: panels, variables, layouts, tags, system dashboards, public sharing and list filtering.
- **Dashboard**: name, display_name, spec, tags, locked, schema_version, source
- **DashboardPanel**: id, kind, name, spec
- **DashboardVariable**: name, kind, spec
- **PublicDashboard**: dashboard_id, secret, spec
- States Dashboard: draft -> published -> locked
- `DSH-R01` Dashboards use the Perses v2 schema (schemaVersion v6 for v2 dashboards) with panels, variables and layout sections in spec.
- `DSH-R02` Panel kinds cover metrics timeseries, traces list/flamegraph, logs table, value/stat, heatmap and text; each panel holds one or more queries.
- `DSH-R03` Variables parameterize panels and queries; changing a variable re-runs every dependent query.
- `DSH-R04` Dashboard names are unique and immutable per organization; displayName is the editable label.
- `DSH-R05` locked dashboards reject updates and patches; only org admins can lock or unlock them.
- `DSH-R06` System dashboards ship predefined definitions per service and cannot be edited or deleted by users.
- `DSH-R07` Tags organize dashboards; list endpoints filter by a query expression over name, description, tags, created_by and timestamps plus sort by updated_at, created_at or name.
- `DSH-R08` Public dashboards expose a read-only view through a shareable secret link; panel queries may be redacted for public viewers.
- `DSH-R09` Legacy v1-schema dashboards remain listed but cannot be fetched or edited through v2 endpoints until converted.
- `DSH-R10` Dashboard list responses omit panel bodies; fetching a dashboard returns the full spec including panels, variables and layouts.
- `DSH-R11` Saved dashboard views store list filter and sort presets scoped to the organization and user.

**Stories:**
- `DSH-UC01` [P1] Editor builds a service overview dashboard (DSH-R01, DSH-R02, DSH-R03)
  - Given panels for request rate, error rate and p99 latency with a service variable, when the user picks a service, then all panels refresh with that filter
- `DSH-UC02` [P2] Admin shares a dashboard publicly (DSH-R08)
  - Given a public link secret, when an unauthenticated user opens it, then they see the dashboard read-only without org credentials

## access (ACC) - Organizations, users and authorization: roles ADMIN/EDITOR/VIEWER, memberships, service accounts and OpenFGA relation checks.
- **Organization**: name, alias, display_name, key
- **User**: email, name, auth_tokens, role_in_orgs
- **Membership**: user_id, org_id, role
- **ServiceAccount**: name, org_id, tokens
- States Membership: invited -> active -> removed
- `ACC-R01` Every tenant is an Organization identified by a unique name/alias with a numeric key used for ClickHouse partitioning.
- `ACC-R02` Roles are ADMIN, EDITOR and VIEWER per organization; ADMIN manages members and settings, EDITOR can mutate resources, VIEWER is read-only.
- `ACC-R03` A user can belong to multiple organizations and switches context; each request is authorized against the active organization.
- `ACC-R04` Authorization is evaluated through OpenFGA relations: organization roles act as assignees and resources declare relations like read/update/delete checked against the caller.
- `ACC-R05` Service accounts belong to one organization and hold tokens usable as API credentials with the permissions of their assigned role.
- `ACC-R06` Personal access tokens authenticate API calls on behalf of a user with that user's organization roles.
- `ACC-R07` SSO supports SAML and OIDC domain configurations that map external identities to SigNoz users and roles.
- `ACC-R08` Authentication supports email/password with optional MFA factors and OAuth providers such as Google and GitHub.
- `ACC-R09` Removing a member revokes their access to the organization; their created resources remain owned by the org.
- `ACC-R10` Audit events record who created, updated or deleted resources together with the acting identity and timestamp.

**Stories:**
- `ACC-UC01` [P1] Admin invites an editor to the organization (ACC-R02, ACC-R03)
  - Given an invited member accepting with EDITOR role, when they open dashboards, then they can create and edit but not manage users
- `ACC-UC02` [P1] CI authenticates with a service account token (ACC-R05, ACC-R06)
  - Given a service account token, when the API is called, then the request is authorized as that account's role inside its organization
- `ACC-UC03` [P2] Org configures SAML SSO for the team (ACC-R07)
  - Given a SAML domain config, when a user signs in via the IdP, then they are provisioned or matched with the configured role mapping

## telemetry (TEL) - Telemetry data model stored in ClickHouse: spans and traces, metrics series and logs with attributes, exemplars and service-level aggregation.
- **Span**: span_id, trace_id, parent_span_id, name, kind, start_time, duration, status_code, status_message, resource_attributes, span_attributes, events, references
- **Trace**: trace_id, root_span, span_count, services, duration
- **MetricSeries**: name, type, unit, temporality, resource_attributes, data_points
- **LogRecord**: timestamp, severity, body, trace_id, span_id, attributes
- States Span: ingested -> stored -> queryable -> expired
- `TEL-R01` A span carries span_id, trace_id, optional parent_span_id, name, kind, start time, duration, status code/message and W3C trace_state.
- `TEL-R02` Span attributes split into resource attributes (always including service.name) and span attributes, plus timestamped events and parent/link references.
- `TEL-R03` Traces group spans by trace_id; the root span has empty parent_span_id and the trace aggregates services, span count and duration.
- `TEL-R04` Spans expose derived stats such as own time (duration minus children), subtree span counts and error propagation counts for flamegraph rendering.
- `TEL-R05` Metric series carry name, type (gauge, sum, histogram, summary), unit, temporality and resource attributes with timestamped data points.
- `TEL-R06` Exemplars link metric data points back to the trace and span that produced them, enabling metrics-to-traces drill-down.
- `TEL-R07` Log records carry timestamp, severity, body and optional trace_id/span_id correlation plus attributes for filtering.
- `TEL-R08` All telemetry is stored per organization and partitioned by org key so queries never cross tenant boundaries.
- `TEL-R09` Span status derives from status_code_string (Unset, Ok, Error) and has_error flags; HTTP and gRPC status codes are promoted to dedicated columns.
- `TEL-R10` Common resource attributes such as service.name, k8s namespace and pod name are materialized for efficient filtering and grouping.

**Stories:**
- `TEL-UC01` [P1] Viewer opens a trace and sees the span waterfall (TEL-R01, TEL-R02, TEL-R04)
  - Given a trace_id, when the trace detail loads, then spans render hierarchically with durations, errors and service names
- `TEL-UC02` [P2] Viewer jumps from a latency spike to the causing trace (TEL-R06)
  - Given a metric data point with exemplars, when the user clicks one, then the linked trace opens directly

## Non-functional
- `NF01` Queries execute against ClickHouse over a bounded time range with a maximum step and row limit to keep responses interactive.
- `NF02` Alert evaluation runs on a per-rule frequency inside a rolling or cumulative evaluation window and writes firing state to the alertmanager.
- `NF03` All tenant data is partitioned by org_id; every read and write is scoped to the caller's organization.
- `NF04` Authorization decisions are evaluated through OpenFGA relations derived from organization roles (ADMIN, EDITOR, VIEWER).
- `NF05` Notification channel credentials are stored encrypted and are never returned in list responses.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream SigNoz/signoz at commit 2c2532a98a8257a05c1c5bc60cd8540e4914af20 on branch main.
- `A02` Coverage focuses on pkg/ services (querier, alertmanager, rules, authn/authz, apiserver modules) and pkg/types contracts; ee/ enterprise internals, frontend and the separate OTel collector are out of scope.
- `A03` SigNoz is multi-tenant by organization; community edition ships core modules while ee/ adds licensed features.

## Constraints
- **team**: SigNoz/signoz open-source community (SigNoz); SigNoz Cloud and ee/ enterprise modules are separate offerings
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget for core observability
- **infra_allowed**: ['Go runtime monorepo (pkg/ community services, ee/ enterprise modules)', 'ClickHouse columnar store for telemetry', 'SQLite or PostgreSQL-compatible store for metadata (bun/sqlstore)', 'Redis cache', 'OpenFGA authorization service', 'OTLP collectors and Docker-based deployment']
- **infra_forbidden**: ['proprietary datastore required for core telemetry', 'mandatory SaaS account for self-hosted observability']

## Technical plan
- **backend**: Go monorepo: pkg/ community services (querier, alertmanager, rules, apiserver modules, authn/authz) plus ee/ licensed enterprise modules
- **telemetry_store**: ClickHouse via clickhouse-go for spans, traces, metrics and logs partitioned by org key
- **metadata_store**: SQLite/PostgreSQL-compatible store via bun/sqlstore for orgs, users, dashboards, rules and channels
- **cache**: Redis via go-redis for query and authz caching
- **authz**: OpenFGA relation-based authorization derived from organization roles (ADMIN, EDITOR, VIEWER)
- **ingest**: OTLP over HTTP/gRPC from the SigNoz OTel Collector into the telemetry store
- **frontend**: Vue single-page app under frontend/ consuming the apiserver modules
- **dashboards**: Perses v2 dashboard schema (schemaVersion v6) with panels, variables and layouts
- `D01` Store all telemetry in ClickHouse and keep only metadata in the relational store
  - because: NF01: queries execute against ClickHouse over bounded time ranges; TEL-R08 partitions telemetry by org key so tenant queries never cross boundaries
  - rejected: A single relational database for both metadata and telemetry
  - accepted_loss: Dashboards and alerts must join metadata lookups with ClickHouse queries
  - revisit_when: Upstream replaces ClickHouse or changes the telemetry schema
- `D02` Evaluate authorization through OpenFGA relations derived from organization roles
  - because: NF04 and ACC-R04: OpenFGA relations act as assignees and resources declare read/update/delete relations checked against the caller
  - rejected: Hard-coded role checks scattered through each service
  - accepted_loss: Authorization depends on an external OpenFGA service staying consistent
  - revisit_when: Upstream replaces OpenFGA or changes the relation model
- `D03` Adopt the Perses v2 schema for dashboards with panels, variables and layout sections
  - because: DSH-R01 fixes the Perses v2 schema (schemaVersion v6); DSH-R09 keeps legacy v1 dashboards listed but read-only until converted
  - rejected: A SigNoz-proprietary dashboard JSON format
  - accepted_loss: Dashboard specs must track upstream Perses schema evolution
  - revisit_when: Upstream migrates to a newer Perses schema version
- `D04` Partition every tenant's data by org key and scope all reads and writes by org_id
  - because: NF03 and TEL-R08/ALT-R09/DEL-R10: all tenant data is partitioned by org and every rule, policy and silence is filtered by org_id
  - rejected: Shared tables relying only on application-level filters
  - accepted_loss: Every query carries org scoping and cross-org analytics are impossible by design
  - revisit_when: Upstream introduces a different tenancy model

## Data model
- **Organization**: name, alias, display_name, key
  - org_id -> Membership (one-to-many)
  - org_id -> ServiceAccount (one-to-many)
- **User**: email, name, auth_tokens, role_in_orgs
  - user_id -> Membership (one-to-many)
- **Membership**: user_id, org_id, role
  - org_id -> Organization (many-to-one)
  - user_id -> User (many-to-one)
- **ServiceAccount**: name, org_id, tokens
  - org_id -> Organization (many-to-one)
- **NotificationChannel**: name, display_name, kind, config
- **NotificationPolicy**: name, filters, receiver, group_by, group_wait, group_interval, repeat_interval
  - receiver -> NotificationChannel (many-to-one)
- **AlertRoute**: matchers, receiver, continue, group_by
  - receiver -> NotificationChannel (many-to-one)
- **Silence**: matchers, starts_at, ends_at, created_by
- **AlertRule**: alert_name, alert_type, rule_type, rule_condition, evaluation, notification_settings, labels, annotations, disabled
  - rule_condition -> RuleCondition (one-to-one)
- **RuleCondition**: query, thresholds, formula, disabled
- **EvaluationEnvelope**: kind, eval_window, frequency, schedule, timezone
- **Dashboard**: name, display_name, spec, tags, locked, schema_version, source
  - spec -> DashboardPanel (one-to-many)
  - spec -> DashboardVariable (one-to-many)
  - dashboard_id -> PublicDashboard (one-to-many)
- **DashboardPanel**: id, kind, name, spec
- **DashboardVariable**: name, kind, spec
- **PublicDashboard**: dashboard_id, secret, spec
  - dashboard_id -> Dashboard (many-to-one)
- **BuilderQuery**: signal, filter, aggregations, group_by, order_by, limit, step_interval, disabled
- **QueryRangeRequest**: start, end, request_type, composite_query, variables
  - composite_query -> BuilderQuery (one-to-many)
- **QueryResult**: type, series, rows, total
- **Span**: span_id, trace_id, parent_span_id, name, kind, start_time, duration, status_code, status_message, resource_attributes, span_attributes, events, references
  - trace_id -> Trace (many-to-one)
  - parent_span_id -> Span (many-to-one)
- **Trace**: trace_id, root_span, span_count, services, duration
  - root_span -> Span (many-to-one)
- **MetricSeries**: name, type, unit, temporality, resource_attributes, data_points
- **LogRecord**: timestamp, severity, body, trace_id, span_id, attributes
  - trace_id -> Trace (many-to-one)
  - span_id -> Span (many-to-one)

## Contracts
- Contract `otlp_ingest` [http] otel_collector -> telemetry (TEL-R01, TEL-R02, TEL-R03, TEL-R05, TEL-R06, TEL-R07, TEL-R08, TEL-R09, TEL-R10)
  - idempotency: Spans carry span_id and trace_id with W3C trace_state; log and metric records carry timestamps and correlation ids, so re-ingested batches deduplicate by identity (TEL-R01, TEL-R07, TEL-R08)
- Contract `query_api` [http] query -> dashboards -> alert-rules -> api_clients (QUY-R01, QUY-R02, QUY-R03, QUY-R04, QUY-R05, QUY-R06, QUY-R07, QUY-R08, QUY-R09, QUY-R10, QUY-R11)
  - idempotency: Queries are scoped to the caller's organization and bounded time range; builder queries compile deterministically to ClickHouse SQL (QUY-R02, QUY-R08, QUY-R09)
- Contract `alert_evaluation` [job] alert-rules -> alert-delivery (ALT-R01, ALT-R02, ALT-R03, ALT-R04, ALT-R05, ALT-R06, ALT-R07, ALT-R08, ALT-R09, ALT-R10, ALT-R11)
  - idempotency: Evaluation runs per rule on its frequency inside a rolling or cumulative window and writes firing state for the alertmanager (ALT-R03, ALT-R05)
  - on_failure: A disabled rule is neither evaluated nor notified; failed evaluations retry on the next scheduled frequency without losing rule state (ALT-R04, ALT-R05)
- Contract `alert_routing` [event] alert-delivery -> slack -> smtp_server -> pagerduty -> opsgenie -> msteams -> googlechat -> jira -> incidentio -> telegram -> webhook_endpoint (DEL-R01, DEL-R02, DEL-R03, DEL-R04, DEL-R05, DEL-R06, DEL-R07, DEL-R08, DEL-R09, DEL-R10, DEL-R11)
  - idempotency: Alerts sharing group_by label values are batched into one notification; route matchers evaluate top-down with continue fan-out (DEL-R06, DEL-R07)
  - on_failure: Channel configs are write-only and test sends validate delivery before reliance; silences and inhibitions suppress noisy repeats (DEL-R03, DEL-R08, DEL-R09)
- Contract `dashboard_render` [screen] dashboards -> query -> public_viewers (DSH-R01, DSH-R02, DSH-R03, DSH-R04, DSH-R05, DSH-R06, DSH-R07, DSH-R08, DSH-R09, DSH-R10, DSH-R11)
  - idempotency: Dashboard variables are substituted into query filters at render time; locked dashboards reject updates and public links expose redacted read-only views (DSH-R03, DSH-R05, DSH-R08)
- Contract `authz_enforcement` [http] access -> query -> dashboards -> alert-rules -> alert-delivery (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R08, ACC-R09, ACC-R10)
  - idempotency: Authorization decisions are evaluated through OpenFGA relations per request against the caller's active organization (ACC-R03, ACC-R04)
- Contract `public_dashboard_share` [http] dashboards -> public_viewers (DSH-R08, DSH-R10)
  - idempotency: Public dashboards expose a read-only view through a shareable secret link with redacted panel queries (DSH-R08)

---
Gate status: OK
