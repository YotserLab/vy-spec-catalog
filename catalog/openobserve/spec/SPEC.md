# Spec (generated; do not edit)

**Open-source observability platform ingesting logs, metrics, traces and profiles with SQL search, dashboards, alerts and pipelines.**  (size L)

**Users:** root_admin: Deployment superuser (Root role) with access to every organization and node administration; org_admin: Organization administrator who manages members, roles, streams, alerts, dashboards and organization settings; editor: Team member who can create and edit streams, dashboards, alerts and pipelines but cannot manage access; viewer: Read-only member who can search data and view dashboards, alerts and incidents; service_account: Machine identity (service account token) for API automation, assigned an org role like a human user; ingested_client: Instrumented application or collector that ships telemetry through org-scoped ingestion tokens

**Scope:** Multi-tenant organizations with users, roles, invites, service accounts and ingestion tokens; Streams of types Logs, Metrics, Traces, Profiles, ServiceGraph, EnrichmentTables, Filelist and Metadata with per-stream settings and retention; Ingestion over HTTP bulk/JSON, OTLP, Prometheus remote write and Loki-compatible endpoints backed by a write-ahead log; SQL search across streams with full-text search, histograms, streaming endpoints and trace reconstruction; Dashboards with panels, variables, folders and public share links; Alerts with query and trigger conditions, destinations, incidents, downtimes and muting; Pipelines applying VRL transformations, enrichment tables, derived streams and backfills

**Out of scope:** Enterprise-only modules (enterprise/ directory), licensing enforcement and SRE-agent internals; Frontend Vue implementation details; gRPC/FlightSQL internal query protocol details and cluster/scheduler internals; AI chat and MCP server features beyond their org-scoped contracts; S3/GCS/Azure storage driver internals and compaction mechanics

## access (ACC) - Organizations, users, roles, invites, service accounts and ingestion tokens that define who can access which tenant data.
- **User**: id, email, name, role, orgs, status
- **Organization**: identifier, name, identifier_case
- **Invite**: email, role, status
- **ServiceAccount**: name, token, role, org_id
- **IngestionToken**: name, value, org_id, status
- States User: invited -> active -> disabled
- States IngestionToken: active -> revoked
- `ACC-R01` Every organization-scoped resource carries org_id and all reads and writes are filtered by the caller's organization.
- `ACC-R02` A user holds a role per organization and can belong to several organizations, switching org context per request.
- `ACC-R03` Built-in org roles are Root, Admin, Editor, Viewer, User, ServiceAccount and SreAgent with descending privileges; Viewer is read-only and User has login-only access.
- `ACC-R04` An organization admin invites users by email; the invitee activates membership by accepting the invite with the assigned role.
- `ACC-R05` Service accounts authenticate API calls and are assigned an org role, behaving like a human user for authorization.
- `ACC-R06` Ingestion tokens are org-scoped credentials that only authorize writing telemetry, never reading data back.
- `ACC-R07` The Root role bypasses org-level checks and can administer every organization and cluster node.
- `ACC-R08` Stream-level read access is resolved through authorization relations so a member can be granted a subset of streams.
- `ACC-R09` Credentials such as SAML/OIDC secrets, service-account tokens and ingestion token values are stored encrypted and never returned in plain text.
- `ACC-R10` Audit records capture administrative actions such as user, role and resource changes per organization.
- `ACC-R11` Removing a user from an organization revokes their access to its resources; demoting a role takes effect on the next request.
- `ACC-R12` Ingestion tokens can be created, listed, rotated and revoked per org; a revoked token fails authentication immediately.

**Stories:**
- `ACC-UC01` [P1] Org admin invites a teammate and assigns them the Editor role (ACC-R02, ACC-R03, ACC-R04)
  - Given an org admin, when they invite an email with role Editor, then the invitee can accept and gains editor access to that org only
- `ACC-UC02` [P1] Service ships logs with an org ingestion token (ACC-R06, ACC-R12)
  - Given a valid ingestion token for org A, when a client posts records to org A stream, then the write is accepted; the same token cannot read org A data

## streams (STM) - Streams of typed observability data with per-stream settings, partitioning, indexing options and retention policy.
- **Stream**: name, stream_type, org_id, stats, settings
- **StreamSettings**: partition_keys, full_text_search_keys, index_fields, bloom_filter_fields, storage_type, data_retention, extended_retention_days, partition_time_level, max_query_range
- States Stream: created -> active -> deleted
- `STM-R01` A stream has a name, a stream_type (Logs, Metrics, Traces, Profiles, ServiceGraph, EnrichmentTables, Filelist, Metadata) and per-stream statistics.
- `STM-R02` Streams are created implicitly on first ingestion; there is no explicit create step required before writing.
- `STM-R03` Stream settings control partition keys, full-text search keys, index fields, bloom filter fields, storage type, retention days, max query range and partition time level.
- `STM-R04` data_retention defines how many days of data are kept; extended_retention_days allows longer retention for selected time ranges.
- `STM-R05` Partitioning splits stored files by partition keys and time level so queries prune files without scanning everything.
- `STM-R06` Stream statistics such as row count, storage size and time range are maintained per stream for capacity reporting.
- `STM-R07` Deleting a stream removes its stored data files; the operation is destructive and confirmed at the UI level.
- `STM-R08` Settings changes apply to new writes; previously stored files keep the layout they were written with.
- `STM-R09` Stream names are unique within an organization and appear in ingest and query endpoint paths.
- `STM-R10` Stats endpoints expose per-stream ingestion volume, storage usage and schema field lists for monitoring.

**Stories:**
- `STM-UC01` [P1] First write to a new stream name creates the stream automatically (STM-R02, STM-R09)
  - Given org A has no stream named app-logs, when the first batch is ingested, then stream app-logs exists with type Logs and stats initialized
- `STM-UC02` [P2] Admin shortens retention on a high-volume stream (STM-R03, STM-R04, STM-R08)
  - Given a stream with 30-day retention, when data_retention is set to 7, then new writes follow the new policy while older files remain until expiry

## ingestion (ING) - Write paths that accept telemetry over HTTP/gRPC endpoints, persist to the write-ahead log and route records into typed streams.
- **IngestBatch**: org_id, stream_name, records, auth
- **IngestRecord**: fields, _timestamp, _stream
- States IngestBatch: received -> wal_persisted -> flushed -> stored
- `ING-R01` Logs and JSON records are ingested through bulk endpoints that accept arrays of objects with an optional _timestamp in microseconds.
- `ING-R02` OpenTelemetry OTLP endpoints accept protobuf or JSON payloads for logs, metrics and traces under each organization.
- `ING-R03` Prometheus remote-write and Loki-compatible push endpoints are accepted for metrics and logs interoperability.
- `ING-R04` Every ingest request is authenticated by an org ingestion token or user credentials with write permission; unauthenticated writes are rejected.
- `ING-R05` Records are routed to the stream named in the request path; unknown fields are indexed according to the stream's settings.
- `ING-R06` HTTP and gRPC ingestion share the same write pipeline and persist to the write-ahead log before flushing to object storage.
- `ING-R07` Writes are acknowledged after WAL persistence, giving at-least-once semantics so clients can safely retry duplicates.
- `ING-R08` Pipelines attached to the target stream transform records during ingestion before indexing.
- `ING-R09` Per-org and per-token rate limits reject excess writes with a 429 status and Retry-After hint.
- `ING-R10` Records without a timestamp get a server-assigned _timestamp; supplied timestamps outside the queryable range are still stored.
- `ING-R11` Ingest rejection reasons (bad payload, auth failure, rate limit) are recorded for diagnostics without leaking other tenants' data.
- `ING-R12` gRPC streaming ingestion is used by high-throughput clients and applies the same validation as HTTP bulk ingest.

**Stories:**
- `ING-UC01` [P1] Client bulk-posts a batch of log records to a stream (ING-R01, ING-R04, ING-R07)
  - Given a valid ingestion token, when a client posts an array of JSON records to /api/{org}/{stream}/_json, then records are WAL-persisted and acknowledged for retry safety
- `ING-UC02` [P1] Collector ships OTLP traces for an org (ING-R02, ING-R05, ING-R06)
  - Given OTLP protobuf traces posted to the org OTLP endpoint, when accepted, then spans land in the traces stream via the same WAL pipeline

## search (SRCH) - SQL search across streams with full-text search, histograms, streaming results, trace reconstruction and authorization filtering.
- **SearchQuery**: sql, org_id, streams, time_range
- **SearchResult**: hits, sql_columns, total, took_ms
- **Histogram**: field, interval, buckets
- States SearchQuery: submitted -> parsing -> planning -> executing -> done | failed
- `SRCH-R01` Search executes a SQL-like query per organization over one or more streams, supporting field selection, WHERE filters and aggregation functions.
- `SRCH-R02` Full-text search matches against the stream's configured full_text_search_keys.
- `SRCH-R03` Histogram queries return time-bucketed counts for a field over the requested range.
- `SRCH-R04` Streaming endpoints (_search_stream, _search_multi_stream, traces latest_stream) return results incrementally; one-shot endpoints remain for API use.
- `SRCH-R05` Queries are bounded by time range and per-stream max_query_range; expired data is pruned by file selection before scanning.
- `SRCH-R06` Results combine SQL result columns with hits carrying _timestamp and record fields, plus a total count and elapsed time.
- `SRCH-R07` Authorization filters the queried streams to those the caller can read before execution.
- `SRCH-R08` Trace queries reconstruct spans grouped by trace_id with service attribution for waterfall rendering.
- `SRCH-R09` Invalid SQL, unknown streams or unsupported functions return 4xx errors with parse messages instead of partial data.
- `SRCH-R10` Saved queries can be stored per organization for reuse in dashboards and alerts.
- `SRCH-R11` Search supports pagination via from/size or cursor-style offsets with server-enforced maximum page sizes.
- `SRCH-R12` Cross-stream search (_search_multi) unions results across the listed streams applying the same SQL shape.

**Stories:**
- `SRCH-UC01` [P1] Viewer searches error logs in a stream over the last hour (SRCH-R01, SRCH-R02, SRCH-R06)
  - Given a viewer with stream access, when they run a SQL query filtering level=error over the last hour, then matching hits return with timestamps and fields
- `SRCH-UC02` [P2] Viewer opens a trace and sees its spans (SRCH-R08, SRCH-R04)
  - Given a trace_id, when the trace detail loads via the streaming endpoint, then spans arrive grouped by trace with service names and durations

## dashboards (DSH) - Org-scoped dashboards with panels, variables, folders and public share links rendering live query results.
- **Dashboard**: name, org_id, panels, variables, folder_id, owner
- **Panel**: title, query, visualization, time_range
- **Variable**: name, source, default
- **PublicDashboard**: slug, dashboard_id, enabled
- States Dashboard: draft -> published -> archived | deleted
- `DSH-R01` A dashboard belongs to an organization and holds an ordered set of panels each with title, query and visualization type.
- `DSH-R02` Panel queries run through the same SQL search engine as ad-hoc search, with variables substituted at render time.
- `DSH-R03` Dashboard variables parameterize queries (service, level, region) with values resolved dynamically from stream data.
- `DSH-R04` Dashboards can be organized into folders and listed with pagination and name/folder filters.
- `DSH-R05` Dashboard create, update and delete require Editor role or higher; viewers can only view.
- `DSH-R06` Publishing a dashboard creates a public share link that serves read-only panel data to anonymous visitors.
- `DSH-R07` Public data endpoints execute the panel queries within the dashboard's configured time range without authentication.
- `DSH-R08` Dashboard records track owner and timestamps; updates overwrite the stored definition.
- `DSH-R09` Deleting a dashboard removes its panels and variables; there is no trash or recovery in the OSS edition.

**Stories:**
- `DSH-UC01` [P1] Editor builds a dashboard with panels querying error rates (DSH-R01, DSH-R02, DSH-R03)
  - Given an editor, when they create a dashboard with panels and a service variable, then each panel renders query results filtered by the variable
- `DSH-UC02` [P2] Team shares a dashboard publicly via link (DSH-R06, DSH-R07)
  - Given a published dashboard, when an anonymous visitor opens the public link, then panel data loads without login within the configured range

## alerts (ALT) - Alert rules evaluated on schedules or real time that notify destinations and manage incidents, downtimes and muting.
- **Alert**: name, org_id, stream_name, query_condition, trigger_condition, destinations, enabled, creates_incident
- **Incident**: alert_id, state, timeline, assignee
- **Downtime**: scope, schedule, status
- **Destination**: type, config, credentials
- States Alert: created -> enabled -> firing -> resolved -> disabled
- States Incident: open -> acknowledged -> resolved
- `ALT-R01` An alert defines a query condition (SQL query over a stream) and a trigger condition (evaluation frequency, threshold, silence period).
- `ALT-R02` Alerts evaluate on a fixed frequency (minutes or cron) or in real-time mode over incoming data.
- `ALT-R03` When the trigger condition matches, the alert fires and notifies its configured destinations such as email, Slack, PagerDuty or webhook.
- `ALT-R04` Alerts can automatically create incidents that track state, timeline events and support acknowledge and resolve transitions.
- `ALT-R05` Recovery notifications are sent when the condition clears, controlled by notify_on_recovery and keep_firing_for settings.
- `ALT-R06` Downtimes and mute windows suppress notifications for matching alerts during scheduled one-time or recurring periods.
- `ALT-R07` Notification destinations are org-level resources with type-specific configs; credentials are stored encrypted.
- `ALT-R08` Warning, firing and recovery levels can route to different destination sets.
- `ALT-R09` Alert definitions are versioned and record owner, last_edited_by and updated_at.
- `ALT-R10` Evaluation persists last triggered and last satisfied timestamps per alert for staleness and flapping detection.
- `ALT-R11` Composite alerts combine child alerts with their own trigger logic and deduplicate notifications.

**Stories:**
- `ALT-UC01` [P1] Editor creates an alert on error count and gets notified (ALT-R01, ALT-R02, ALT-R03, ALT-R07)
  - Given an editor and a Slack destination, when an alert on error count crosses its threshold at the next evaluation, then a notification is sent to Slack
- `ALT-UC02` [P2] On-call acknowledges and resolves an incident (ALT-R04, ALT-R06)
  - Given a firing alert that created an incident, when a responder acknowledges it during a scheduled downtime, then the incident state updates and notifications stay muted

## pipelines (PIP) - Org-scoped ingestion pipelines that transform stream records with VRL functions, enrichments, derived streams and backfills.
- **Pipeline**: id, org, name, stream, functions, enabled, version
- **EnrichmentTable**: name, org_id, data
- **DerivedStream**: name, source_pipeline, target_stream
- States Pipeline: draft -> enabled -> disabled -> deleted
- `PIP-R01` A pipeline is an ordered set of transformation functions applied to records of a target stream during ingestion.
- `PIP-R02` Pipelines use VRL (Vector Remap Language) programs to parse, filter, enrich and route records.
- `PIP-R03` A pipeline can be enabled or disabled; disabled pipelines let records pass through unchanged.
- `PIP-R04` Enrichment tables provide lookup data joined into records by key during pipeline execution.
- `PIP-R05` Derived streams write transformed records into a separate stream so processed data can be queried independently.
- `PIP-R06` Pipelines are organization-scoped and each targets exactly one stream or stream pattern.
- `PIP-R07` Function errors are captured per node and surfaced as pipeline error info without silently dropping records.
- `PIP-R08` Pipelines support backfill jobs that reprocess historical data of the target stream.
- `PIP-R09` Pipeline definitions are versioned; edits create a new version applied to subsequent writes.
- `PIP-R10` Stream-type-specific pipelines exist for metrics and traces with dedicated function sets.

**Stories:**
- `PIP-UC01` [P1] Editor creates a pipeline that parses JSON fields from raw logs (PIP-R01, PIP-R02, PIP-R03, PIP-R09)
  - Given an enabled pipeline on stream app-logs, when a raw record arrives, then VRL functions extract fields and the enriched record is indexed
- `PIP-UC02` [P2] Editor routes enriched records to a derived stream (PIP-R04, PIP-R05)
  - Given an enrichment table of service metadata, when the pipeline matches records by service name, then enriched copies are written to the derived stream

## Non-functional
- `NF01` Ingestion acknowledges writes after WAL persistence so clients can safely retry (at-least-once semantics).
- `NF02` Every resource is organization-scoped; all reads and writes filter by org_id so tenants never see each other's data.
- `NF03` Stream data lives in object storage as compressed columnar files partitioned by time level and partition keys.
- `NF04` Search and alert evaluation prune files by time range and partition keys before scanning, bounded by per-stream max_query_range.
- `NF05` Stream-level authorization resolves through relation checks so members can be granted subsets of streams.
- `NF06` Secrets, tokens and credentials are stored encrypted and never returned in plain text in API responses.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream openobserve/openobserve at commit bb45e481d60834ba339373ba2cfd81b35ef652e3 on branch main.
- `A02` Coverage focuses on the OSS community surface (api handlers, core services, common meta models); enterprise, frontend internals, gRPC internals and storage drivers are out of scope.
- `A03` OpenObserve is multi-tenant by organization; a super cluster deployment adds region/leader concepts not modeled here.

## Constraints
- **team**: OpenObserve Inc. engineering team plus community contributors
- **deadline**: na: continuous-release observability platform
- **budget_monthly**: na: open-source (AGPL) self-hosted deployment
- **infra_allowed**: ['local disk for WAL and cache', 'S3/GCS/Azure-compatible object storage for columnar data', 'single-node or multi-node Rust deployment', 'OTLP/Prometheus/Loki-compatible ingest endpoints']
- **infra_forbidden**: ['Elasticsearch/OpenSearch as required store', 'Kafka as required broker', 'mandatory SaaS control plane']

## Technical plan
- **language**: Rust (tokio async) single binary covering API, ingester, querier and compactor roles
- **storage**: local WAL + object storage (S3/GCS/Azure) holding compressed Parquet columnar files partitioned by stream and time
- **query**: custom SQL engine (DataFusion-based) with full-text search over inverted index files
- **ingest**: HTTP bulk/JSON, OTLP, Prometheus remote-write and Loki endpoints fronted by a write-ahead log
- **frontend**: Vue 3 single-page app served by the same binary
- **tenancy**: organization-scoped rows with relation-based stream-level authorization
- `D01` Store stream data as immutable compressed Parquet files in object storage instead of a mutable database
  - because: NF03 and STM rules require time-partitioned, pruneable files; object storage keeps retention and compaction cheap at petabyte scale
  - rejected: mutable row store with updates/deletes
  - accepted_loss: ingest must buffer through a WAL and queries pay file-open overhead
  - revisit_when: sub-second freshness requirements exceed what WAL-to-file flush provides
- `D02` Acknowledge ingestion after WAL persistence to get at-least-once semantics
  - because: NF01 and ING rules require clients to retry safely; acking before flush would lose data on crash
  - rejected: ack before durable write for lower latency
  - accepted_loss: clients may send duplicates that must be deduplicated downstream
  - revisit_when: duplicate volume makes dedup cost exceed the durability benefit
- `D03` Scope every resource by organization id plus relation-based stream grants
  - because: NF02 and ACC/STM rules require tenant isolation and per-stream authorization without a separate policy engine
  - rejected: row-level security inside the storage layer only
  - accepted_loss: every query path must carry org filters and stream checks
  - revisit_when: cross-org analytics or fine-grained per-field ACLs are needed
- `D04` Run pipelines as VRL transformation steps producing derived streams instead of in-query joins
  - because: PIP rules require enrichment tables, derived streams and backfills that persist transformed data once
  - rejected: runtime-only transformations during search
  - accepted_loss: pipeline changes require backfill jobs and versioned function sets
  - revisit_when: transformation logic becomes too complex for VRL and needs a general compute layer

## Data model
- **User**: id, email, name, role, orgs, status
  - orgs -> Organization (many-to-many)
- **Organization**: identifier, name, identifier_case
- **Invite**: email, role, status
- **ServiceAccount**: name, token, role, org_id
  - org_id -> Organization (many-to-one)
- **IngestionToken**: name, value, org_id, status
  - org_id -> Organization (many-to-one)
- **Alert**: name, org_id, stream_name, query_condition, trigger_condition, destinations, enabled, creates_incident
  - org_id -> Organization (many-to-one)
  - stream_name -> Stream (many-to-one)
  - destinations -> Destination (many-to-many)
  - alert_id -> Incident (one-to-many)
- **Incident**: alert_id, state, timeline, assignee
  - alert_id -> Alert (many-to-one)
- **Downtime**: scope, schedule, status
- **Destination**: type, config, credentials
- **Dashboard**: name, org_id, panels, variables, folder_id, owner
  - org_id -> Organization (many-to-one)
  - panels -> Panel (many-to-many)
- **Panel**: title, query, visualization, time_range
- **Variable**: name, source, default
- **PublicDashboard**: slug, dashboard_id, enabled
  - dashboard_id -> Dashboard (one-to-one)
- **IngestBatch**: org_id, stream_name, records, auth
  - org_id -> Organization (many-to-one)
  - stream_name -> Stream (many-to-one)
- **IngestRecord**: fields, _timestamp, _stream
  - _stream -> Stream (many-to-one)
- **Pipeline**: id, org, name, stream, functions, enabled, version
  - org -> Organization (many-to-one)
  - stream -> Stream (many-to-one)
- **EnrichmentTable**: name, org_id, data
  - org_id -> Organization (many-to-one)
- **DerivedStream**: name, source_pipeline, target_stream
  - source_pipeline -> Pipeline (many-to-one)
  - target_stream -> Stream (many-to-one)
- **SearchQuery**: sql, org_id, streams, time_range
  - org_id -> Organization (many-to-one)
  - streams -> Stream (many-to-many)
- **SearchResult**: hits, sql_columns, total, took_ms
- **Histogram**: field, interval, buckets
- **Stream**: name, stream_type, org_id, stats, settings
  - org_id -> Organization (many-to-one)
- **StreamSettings**: partition_keys, full_text_search_keys, index_fields, bloom_filter_fields, storage_type, data_retention, extended_retention_days, partition_time_level, max_query_range

## Contracts
- Contract `ingest_api` [http] ingestion -> streams -> pipelines (ING-R01, ING-R02, ING-R03, ING-R04, ING-R05, ING-R06, ING-R07, ING-R08, ING-R09, ING-R10, ING-R11, ING-R12, STM-R01, STM-R02, STM-R03, STM-R04, STM-R05, STM-R06, STM-R07, STM-R08, STM-R09, STM-R10)
- Contract `wal_flush` [job] ingestion -> streams (ING-R01, ING-R02, ING-R03, ING-R04, ING-R05, ING-R06, STM-R01, STM-R02, STM-R03, STM-R04, STM-R05)
  - idempotency: flushed files are immutable; replayed WAL segments dedupe by record offset
  - on_failure: flush failure keeps WAL segments on local disk and retries on restart; data is never acked-lost
- Contract `pipeline_transform` [job] pipelines -> streams (PIP-R01, PIP-R02, PIP-R03, PIP-R04, PIP-R05, PIP-R06, PIP-R07, PIP-R08, PIP-R09, PIP-R10, STM-R06, STM-R07, STM-R08, STM-R09, STM-R10)
  - idempotency: pipeline runs are versioned; a batch processes each input offset once per pipeline version
  - on_failure: failed batches retry from the last committed offset; poison records are logged per stream
- Contract `alert_evaluation` [job] alerts -> search -> streams (ALT-R01, ALT-R02, ALT-R03, ALT-R04, ALT-R05, ALT-R06, ALT-R07, ALT-R08, ALT-R09, ALT-R10, ALT-R11, SRCH-R01, SRCH-R02, SRCH-R03, SRCH-R04, SRCH-R05, SRCH-R06, SRCH-R07, SRCH-R08, SRCH-R09, SRCH-R10, SRCH-R11, SRCH-R12)
  - idempotency: trigger evaluation is keyed by alert+window; duplicate firings dedupe via incident state
  - on_failure: evaluation errors are retried on the next interval; downtime/muting windows suppress firing per ALT rules
- Contract `dashboard_query` [http] dashboards -> search (DSH-R01, DSH-R02, DSH-R03, DSH-R04, DSH-R05, DSH-R06, DSH-R07, DSH-R08, DSH-R09, SRCH-R01, SRCH-R02, SRCH-R03, SRCH-R04, SRCH-R05)
- Contract `org_provisioning` [http] access -> streams -> alerts -> dashboards -> pipelines (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R08, ACC-R09, ACC-R10, ACC-R11, ACC-R12, STM-R01, ALT-R01, DSH-R01, PIP-R01)

---
Gate status: OK
