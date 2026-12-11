# Spec (generated; do not edit)

**Open-source APM that ingests OpenTelemetry traces, metrics and logs into ClickHouse with querying, dashboards and alerting.**  (size L)

**Users:** user: Authenticated user (email/password or OIDC SSO) who queries telemetry, manages projects and dashboards; ingesting_service: Instrumented application or collector that ships OTLP, Prometheus or Vector data via a project DSN token

**Scope:** Users and projects stored in PostgreSQL with JWT cookie sessions, bcrypt passwords and optional OIDC SSO; Telemetry data model of spans, traces, span events/links and logs stored in ClickHouse; Ingestion over OTLP (traces/logs), Vector logs, Prometheus remote write/read and CloudWatch metrics; Span querying with TQL filters, attributes, groups, systems and trace reconstruction; Metrics dashboards with MQL queries, grid/row layout and Prometheus-compatible read; Alert evaluation primitives (bounds, duration, firingFor) with email alert templates

**Out of scope:** Frontend Vue SPA implementation details; Uptrace Cloud-only features (AI incident analysis, managed alerting UI, Kafka ingestion scale-out); Dashboard revision history and YAML editor internals not present in this repository snapshot; Grafana/Tempo datasource compatibility endpoints beyond the implemented handlers; pkg/taskq, pkg/msgp and other vendored utility libraries

## access (ACC) - Users and projects in PostgreSQL with JWT cookie sessions, bcrypt passwords, OIDC SSO and per-project ingestion DSN tokens.
- **User**: id, email, password_hash, name, avatar, notify_by_email, auth_token
- **Project**: id, name, token, pinned_attrs, group_by_env, prom_compat
- **Session**: user_email, jwt, expires_at
- States Session: active -> expired | revoked
- `ACC-R01` Users authenticate with email and bcrypt-verified password, receiving a JWT stored in the token cookie.
- `ACC-R02` Session tokens expire after 7 days; logout invalidates the session cookie.
- `ACC-R03` OpenID Connect SSO providers can authenticate users in place of or alongside password login.
- `ACC-R04` Every authenticated user can see and use every project; the OSS edition has no per-resource roles.
- `ACC-R05` Projects are created from configuration or API and each carries a unique ingestion token used in DSN-style credentials.
- `ACC-R06` Ingestion endpoints resolve the project from the DSN token in the request; missing or unknown tokens are rejected.
- `ACC-R07` Project settings control pinned attributes, environment grouping, function grouping by service, Prometheus compatibility mode and forced span names.
- `ACC-R08` Users carry preferences such as notify_by_email and avatar used by alert notifications and the UI.
- `ACC-R09` Passwords are stored only as bcrypt hashes; the password field is never serialized to API responses.
- `ACC-R10` User and project records live in PostgreSQL while telemetry lives in ClickHouse.

**Stories:**
- `ACC-UC01` [P1] User logs in and lands on the project list (ACC-R01, ACC-R04, ACC-R05)
  - Given valid credentials, when the user posts login, then a JWT cookie is set and /users/current returns the user plus all projects
- `ACC-UC02` [P1] Collector authenticates ingestion with a project DSN token (ACC-R05, ACC-R06)
  - Given a project token, when telemetry is posted with the DSN credential, then the request is routed to that project; a bad token is rejected

## telemetry (TEL) - Telemetry data model of spans, traces, events, links and log records stored in ClickHouse per project.
- **Span**: id, trace_id, parent_id, project_id, system, group_id, kind, name, display_name, time, duration, duration_self, status_code, status_message, attrs, events, links
- **Trace**: trace_id, root_span, spans, services, duration
- **LogRecord**: timestamp, severity, body, trace_id, span_id, attrs
- States Span: ingested -> stored -> queryable -> expired
- `TEL-R01` A span carries span id, trace id, optional parent id, project id, system, group id, kind, name, display name, start time and duration.
- `TEL-R02` Span kind is one of internal, server, client, producer or consumer; status_code is ok or error with an optional status message.
- `TEL-R03` Spans carry typed attributes (AttrMap), timestamped events and links to other traces, plus derived duration_self and start/end percentages.
- `TEL-R04` A span with name "log" or an event name is treated as a log record correlated to its trace and span.
- `TEL-R05` Traces group spans by trace_id; the root span has no parent and the trace aggregates services, span count and duration.
- `TEL-R06` Children are nested under parents to render span trees and flamegraphs with own-time and subtree metrics.
- `TEL-R07` Log records carry timestamp, severity, body and optional trace_id/span_id correlation plus attributes.
- `TEL-R08` All telemetry is stored per project in ClickHouse with LowCardinality columns for hot filter fields like system, kind and status_code.
- `TEL-R09` Error spans are identified by is_error system markers; HTTP and gRPC status codes feed status_code and has_error style filters.
- `TEL-R10` Common attributes such as service.name, http.method, db.statement and k8s identifiers are promoted to dedicated span attribute columns for efficient filtering.

**Stories:**
- `TEL-UC01` [P1] User opens a trace and sees the span tree (TEL-R01, TEL-R03, TEL-R05, TEL-R06)
  - Given a trace_id, when the trace detail loads, then spans render hierarchically with durations, status and service names
- `TEL-UC02` [P2] User correlates a log line to its trace (TEL-R04, TEL-R07)
  - Given a log span with trace_id and span_id, when opened, then it links back to the parent trace context

## ingestion (ING) - Write paths accepting OTLP traces/logs, Vector NDJSON logs, Prometheus remote write/read and CloudWatch metrics per project.
- **IngestRequest**: project_id, protocol, payload
- **IngestBatch**: spans, logs, timeseries
- States IngestBatch: received -> normalized -> stored
- `ING-R01` OTLP endpoints accept protobuf or JSON trace and log payloads and convert them into the internal span/log model.
- `ING-R02` Vector log ingestion accepts newline-delimited JSON bodies with Content-Type application/x-ndjson or application/json.
- `ING-R03` Prometheus remote-write accepts snappy-compressed write requests and converts time series into metrics data points.
- `ING-R04` Prometheus remote-read serves stored metrics back in Prometheus format for Grafana compatibility.
- `ING-R05` CloudWatch metrics are pulled or pushed through dedicated endpoints into the same metrics store.
- `ING-R06` Every ingestion request resolves the target project from the DSN token; requests without a valid token are rejected.
- `ING-R07` Ingested spans are normalized (attribute keys, names, kinds, timestamps) before being written to ClickHouse.
- `ING-R08` Span consumers route incoming spans to type-specific consumers for spans, logs, events and metrics.
- `ING-R09` Ingestion endpoints return 2xx only after the batch is accepted for storage; malformed payloads return 4xx errors.
- `ING-R10` Project-level Prometheus compatibility mode adjusts naming and semantics for Prometheus-native clients.

**Stories:**
- `ING-UC01` [P1] Instrumented service ships OTLP traces with its project DSN (ING-R01, ING-R06, ING-R07)
  - Given a valid project DSN, when the service posts OTLP spans, then they are normalized and stored under that project
- `ING-UC02` [P2] Vector ships NDJSON application logs (ING-R02, ING-R06)
  - Given Content-Type application/x-ndjson, when Vector posts log lines, then each line is parsed and stored as a log record for the project

## query (QUY) - Span and trace querying with TQL filters, attributes, groups, systems, percentiles, timeseries and trace reconstruction.
- **SpanQuery**: project_id, filter, group_by, time_range, pagination
- **SpanResult**: spans, total, stats
- **TraceView**: trace_id, root_span, span_tree
- States SpanQuery: submitted -> filtered -> aggregated -> returned | failed
- `QUY-R01` Span queries filter by project, time range, system, service, span name, status, duration and attribute matchers.
- `QUY-R02` TQL provides a SQL-like query language with typed tokens for building span filters and aggregations.
- `QUY-R03` Group queries aggregate spans by attribute (service, name, status) returning counts, durations and error rates.
- `QUY-R04` Percentile queries compute latency distributions (p50, p90, p99) over span durations per group.
- `QUY-R05` Timeseries queries bucket span counts or durations over time for chart rendering.
- `QUY-R06` Trace lookup resolves a trace_id into its span tree with root span, children, durations and statuses.
- `QUY-R07` Span detail resolves a single span by trace_id and span_id including attributes, events and links.
- `QUY-R08` Attribute endpoints list distinct attribute keys and values present in the project's telemetry for filter builders.
- `QUY-R09` Group endpoints list and detail span groups used for service-level aggregation and drill-down.
- `QUY-R10` System endpoints enumerate the systems (databases, queues, http) observed in the project's spans.
- `QUY-R11` Search filters support full-text matching on display names and structured token filters parsed by the query lexer.
- `QUY-R12` Query results are bounded by the requested time range and server-side limits on span count.

**Stories:**
- `QUY-UC01` [P1] User finds slow spans in a service over the last hour (QUY-R01, QUY-R04, QUY-R05)
  - Given a service filter and time range, when the user runs a percentile query, then p50/p90/p99 durations return per group
- `QUY-UC02` [P1] User drills from a span group into a specific trace (QUY-R03, QUY-R06, QUY-R07)
  - Given a group with errors, when the user opens a trace_id, then the span tree renders with the failing span highlighted

## metrics (MET) - Metrics storage and dashboards with MQL queries, grid/row layouts, attribute filters and Prometheus-compatible read.
- **Metric**: name, type, unit, attrs
- **Dashboard**: name, project_id, rows, panels
- **GridRow**: dashboard_id, panels
- States Dashboard: draft -> published | deleted
- `MET-R01` Metrics are stored as timestamped data points with name, value, unit and attribute set per project.
- `MET-R02` MQL provides a PromQL-like query language with its own AST for aggregating metrics over time ranges.
- `MET-R03` Dashboards belong to a project and organize panels into rows and grid items with positions and sizes.
- `MET-R04` Dashboard panels run MQL or attribute queries and render charts, tables or single values.
- `MET-R05` Attribute endpoints expose distinct metric attribute keys and values for building filters.
- `MET-R06` Dashboards can be synced from templates so standard monitoring layouts are created automatically.
- `MET-R07` Prometheus remote-read serves stored metrics for Grafana and other Prometheus-compatible tools.
- `MET-R08` CloudWatch metric ingestion normalizes AWS metric shapes into the internal data point model.
- `MET-R09` Cumulative counters are converted to delta representation where required by the query layer.
- `MET-R10` Metric queries are bounded by time range, step interval and server-side result limits.
- `MET-R11` Dashboard usage and data ingestion volume are reported per project for capacity monitoring.

**Stories:**
- `MET-UC01` [P1] User charts request rate for a service from a dashboard (MET-R02, MET-R03, MET-R04)
  - Given a dashboard panel with an MQL query, when the dashboard loads, then the chart renders the metric series over the selected range
- `MET-UC02` [P2] Grafana queries Uptrace as a Prometheus datasource (MET-R07)
  - Given a Prometheus remote-read request, when issued with a valid DSN, then metrics return in Prometheus format

## alerts (ALT) - Alert evaluation primitives that check metric/span values against bounds over a duration and fire after a sustained breach.
- **AlertCheck**: input_values, bounds, duration, firing_for
- **AlertResult**: firing_count, firing_for_count, first_value
- States AlertCheck: ok -> pending -> firing -> resolved
- `ALT-R01` An alert check evaluates a series of input values against min and/or max bounds over a configured duration.
- `ALT-R02` At least one bound (min or max) is required; a zero duration is rejected as invalid configuration.
- `ALT-R03` The check result reports how many inputs are out of bounds (firing) and for how long (firingFor).
- `ALT-R04` An alert fires only after the out-of-bounds condition persists for the configured firing duration.
- `ALT-R05` Email alert templates render metric and error alert notifications with the firing context.
- `ALT-R06` Users opt in to email notifications via the notify_by_email preference on their account.
- `ALT-R07` Alert thresholds support open-ended bounds where only min or only max is set.
- `ALT-R08` Check results expose the first out-of-bounds value and the full input/bounds snapshot for diagnostics.

**Stories:**
- `ALT-UC01` [P1] System detects sustained error rate above threshold (ALT-R01, ALT-R03, ALT-R04)
  - Given error-rate values exceeding max for the firing duration, when the check runs, then the result reports firing count and firingFor
- `ALT-UC02` [P2] User receives an email alert (ALT-R05, ALT-R06)
  - Given a user with notify_by_email enabled, when an alert fires, then an email notification renders with the alert context

## Non-functional
- `NF01` Ingested telemetry is stored in ClickHouse; metadata (users, projects, dashboards, alerts) lives in PostgreSQL.
- `NF02` Ingestion is authenticated per project by a DSN token; UI access requires a JWT session cookie.
- `NF03` Spans carry microsecond-precision timestamps and durations; ClickHouse schema uses LowCardinality for hot filter fields.
- `NF04` Public trace links expose read-only trace views to anonymous visitors via share tokens.
- `NF05` Passwords are stored as bcrypt hashes; session tokens are JWTs signed with the configured secret key.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream uptrace/uptrace at commit 1166d23d849a4ae118c392a13cb526855c458184 on branch master.
- `A02` Coverage focuses on the Go packages present in this repository (org, tracing, metrics, madalarm); cloud-only alerting/dashboard features described in the README are not implemented here and are out of scope.
- `A03` Uptrace OSS has no per-resource roles; every authenticated user can access every project, and ingestion is authorized by project DSN token.

## Constraints
- **team**: na: upstream is maintained by the Uptrace team; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: self-hosted OSS deployment requires only infrastructure for PostgreSQL and ClickHouse
- **infra_allowed**: ['Go binary server (cmd/uptrace) behind a reverse proxy with TLS', 'PostgreSQL for users, projects, dashboards and alert metadata', 'ClickHouse for spans, traces, span events/links and logs', 'inbound OTLP (gRPC/HTTP), Vector NDJSON, Prometheus remote write/read and CloudWatch endpoints', 'SMTP server for email alert notifications']
- **infra_forbidden**: ['managed SaaS control plane as a requirement', 'mandatory Kafka or other message-broker ingestion path', 'per-resource RBAC or multi-tenancy isolation features']

## Technical plan
- **language**: Go (cmd/uptrace boots the server via uber/fx dependency injection)
- **api**: HTTP/gRPC handlers for UI, OTLP, Vector, Prometheus and CloudWatch endpoints
- **metadata_db**: PostgreSQL for users, projects, dashboards, alert config (pkg/org)
- **telemetry_db**: ClickHouse for spans, traces, span events/links, logs and metrics (LowCardinality hot columns)
- **frontend**: Vue SPA (out of scope for backend rules)
- **alerting**: pkg/madalarm in-process alert evaluation with email templates
- `D01` Split storage: PostgreSQL for metadata, ClickHouse for telemetry
  - because: NF01 separates mutable project/user state from high-volume append-only span data; ClickHouse columnar storage matches trace/metric query patterns
  - rejected: Single PostgreSQL for everything, or Elasticsearch for telemetry
  - accepted_loss: Two databases to operate, migrate and back up
  - revisit_when: Telemetry volume outgrows a single ClickHouse cluster
- `D02` Project-scoped ingestion auth via DSN token instead of user sessions or API keys per client
  - because: NF02/ACC-R06 let instrumented services ship data without user credentials; tokens are embedded in DSN-style config
  - rejected: JWT or basic auth on ingestion endpoints
  - accepted_loss: Token leakage grants write access to one project's telemetry stream
  - revisit_when: Tenancy requirements demand per-service credentials or ingestion quotas
- `D03` Single shared user namespace: every authenticated user sees every project, no per-resource roles
  - because: A03 records that the OSS edition deliberately omits RBAC; ACC-R04 encodes it
  - rejected: Role-based access control copied from Uptrace Cloud
  - accepted_loss: No isolation between teams sharing one OSS instance
  - revisit_when: Deployments need team-level project isolation
- `D04` Prometheus-compatible remote read/write endpoints alongside native TQL/MQL
  - because: ING-R03/ING-R04 and ING-R10 let existing Prometheus/Grafana clients integrate without a collector
  - rejected: OTLP-only ingestion with a mandatory collector
  - accepted_loss: Two query languages (TQL/MQL plus PromQL pass-through) to maintain
  - revisit_when: Native query coverage makes the Prometheus bridge redundant

## Data model
- **User**: id: integer pk, email: string unique, password_hash: bcrypt, name: string, avatar: string, notify_by_email: boolean, auth_token: string
  - user_email -> Session (one-to-many)
- **Project**: id: integer pk, name: string, token: string dsn, pinned_attrs: list, group_by_env: boolean, prom_compat: boolean
  - project_id -> Span (one-to-many)
  - project_id -> Dashboard (one-to-many)
  - project_id -> IngestRequest (one-to-many)
  - project_id -> SpanQuery (one-to-many)
- **Session**: user_email: fk User, jwt: string, expires_at: timestamp
  - user_email -> User (many-to-one)
- **AlertCheck**: input_values: list numbers, bounds: min/max, duration: duration, firing_for: duration
- **AlertResult**: firing_count: integer, firing_for_count: integer, first_value: number
  - check -> AlertCheck (one-to-one)
- **IngestRequest**: project_id: fk Project, protocol: enum otlp|vector|prometheus|cloudwatch, payload: bytes
  - project_id -> Project (many-to-one)
  - request -> IngestBatch (one-to-one)
- **IngestBatch**: spans: list, logs: list, timeseries: list
  - request -> IngestRequest (many-to-one)
- **Metric**: name: string, type: enum, unit: string, attrs: map
- **Dashboard**: name: string, project_id: fk Project, rows: list, panels: list
  - project_id -> Project (many-to-one)
  - dashboard_id -> GridRow (one-to-many)
- **GridRow**: dashboard_id: fk Dashboard, panels: list
  - dashboard_id -> Dashboard (many-to-one)
- **SpanQuery**: project_id: fk Project, filter: TQL, group_by: list, time_range: range, pagination: cursor
  - project_id -> Project (many-to-one)
  - query -> SpanResult (one-to-one)
- **SpanResult**: spans: list, total: integer, stats: percentiles
- **TraceView**: trace_id: string, root_span: Span, span_tree: nested
  - trace_id -> Trace (many-to-one)
- **Span**: id: string, trace_id: fk Trace, parent_id: string, project_id: fk Project, system: string, group_id: string, kind: enum, name: string, display_name: string, time: timestamp micros, duration: micros, duration_self: micros, status_code: enum, status_message: string, attrs: map, events: list, links: list
  - trace_id -> Trace (many-to-one)
  - project_id -> Project (many-to-one)
- **Trace**: trace_id: string, root_span: Span, spans: list, services: list, duration: micros
  - trace_id -> Span (one-to-many)
- **LogRecord**: timestamp: timestamp, severity: enum, body: string, trace_id: string, span_id: string, attrs: map
  - trace_id -> Trace (many-to-one)

## Contracts
- Contract `otlp_ingest` [http] opentelemetry_collectors -> ingestion (ING-R01, ING-R06, ING-R07, ING-R09)
  - idempotency: batches are accepted or rejected atomically per ING-R09; retried batches may duplicate spans
- Contract `vector_logs_ingest` [http] vector -> ingestion (ING-R02, ING-R06)
  - idempotency: NDJSON lines are parsed independently; partial lines fail the batch per ING-R02/ING-R09
- Contract `prometheus_remote_write` [http] prometheus -> ingestion (ING-R03, ING-R06, ING-R10)
  - idempotency: snappy-compressed write requests upsert time series; retries are naturally idempotent per sample timestamp
- Contract `prometheus_remote_read` [http] grafana -> ingestion (ING-R04, ING-R10)
  - idempotency: read-only query; repeated calls return the same stored series
- Contract `ui_session_api` [http] web_browser -> access (ACC-R01, ACC-R02, ACC-R03, ACC-R04)
  - idempotency: JWT cookie sessions expire after 7 days (ACC-R02); login is not idempotent-safe to retry blindly
- Contract `alert_email` [job] alerts -> smtp_server (ALT-R04, ALT-R05, ALT-R06)
  - idempotency: firing state is recomputed per evaluation; duplicate sends possible while firing persists
  - on_failure: SMTP failure leaves the alert state unchanged; next evaluation retries the notification

---
Gate status: OK
