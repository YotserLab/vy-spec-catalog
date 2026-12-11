# Spec (generated; do not edit)

**Multi-tenant metrics storage that ingests Prometheus and OTLP data, persists blocks in object storage and serves queries and rules.**  (size L)

**Users:** tenant_writer: Service or Prometheus server pushing metrics for one tenant via remote write, OTLP or Influx; tenant_reader: Service or Grafana querying metrics, series metadata or remote-read data for one or more tenants; operator: Engineer running the cluster who configures limits, overrides, compaction, retention and ruler behavior; alert_consumer: Alertmanager instance receiving notifications produced by tenant rulers

**Scope:** Tenant-scoped remote write/OTLP/Influx ingestion with validation and per-tenant limits; HA replica deduplication; ring-based sharding to ingesters or ingest-storage partitions; per-tenant overrides and federation; block upload/compaction/retention/deletion in object storage; ruler rule-group sync and evaluation with Alertmanager notification; and the query path from frontend through queriers to ingesters and store-gateways

**Out of scope:** PromQL grammar and engine internals; Alertmanager routing and silencing; Grafana UI; authentication and TLS deployment concerns; Kafka ingest-storage internals beyond the write contract; mimirtool and continuous-test tooling; cell-based microservices topology

## ingestion (ING) - Distributor-facing write path that accepts remote write, OTLP and Influx payloads, validates them against per-tenant limits, deduplicates HA replicas and shards accepted series to ingesters or ingest-storage partitions.
- **WriteRequest**: protocol, tenant_id, timeseries, metadata, exemplars
- **Series**: labels, samples, native_histograms, exemplars
- **ValidationResult**: rejected_samples, first_error, discarded_reasons
- **TenantLimit**: ingestion_rate, ingestion_burst_size, max_global_series_per_user, out_of_order_window, creation_grace_period
- **HAReplica**: cluster, replica, accepted, last_seen
- States WriteRequest: received -> relabeled -> validated -> rate_limited -> deduplicated -> sharded -> acked | rejected
- States Series: pending -> accepted | discarded
- States HAReplica: candidate -> accepted -> stale -> failed_over
- `ING-R01` A write request is attributed to a tenant by the scope organization header, and requests without a resolvable tenant are rejected before validation.
- `ING-R02` The distributor accepts Prometheus remote write protobuf, OTLP metrics and Influx line protocol payloads on separate endpoints and normalizes them into one internal write request.
- `ING-R03` A sample whose timestamp is in the future beyond the creation grace period is rejected, and one older than now minus out-of-order window minus past grace period is rejected.
- `ING-R04` A series carrying more label names than the per-series limit, or a label name or value longer than the configured maximum, is discarded and counted by reason.
- `ING-R05` Every rejected or duplicate sample is counted in discarded-samples metrics grouped by tenant, reason and optional group label, and the first validation error is returned to the client.
- `ING-R06` A tenant's ingestion rate is limited to a configurable samples-per-second with a burst allowance; exceeding it rejects the request with a rate-limited response.
- `ING-R07` When the tenant's global in-memory series count across the cluster exceeds its configured maximum, additional new series are rejected while existing series keep accepting samples.
- `ING-R08` Samples tagged with the configured HA cluster and replica labels are deduplicated so that only the currently accepted replica's samples are stored, and failover occurs after the configured timeout without samples from the accepted replica.
- `ING-R09` Each accepted series is hashed by its label set and written to a configurable replication factor of distinct ingester instances, spread across availability zones when zone awareness is enabled.
- `ING-R10` With ingest storage enabled, accepted writes are appended to a durable per-partition write-ahead log before being consumed by ingesters, instead of being sent directly.
- `ING-R11` When merge-duplicate-timeseries is enabled, series sharing the same label set and created timestamp inside one request are merged so duplicate timestamps are deduplicated instead of silently dropped downstream.
- `ING-R12` Native histogram samples are validated against bucket-count limits and, when over the limit, are either rejected or reduced depending on the tenant configuration.
- `ING-R13` Exemplars are validated for timestamp bounds and a maximum per-series-per-request count, with exceeding exemplars dropped without failing the containing series.
- `ING-R14` Metric metadata is validated so every metadata entry names a metric, with over-long HELP text truncated and UNIT dropped when exceeding the metadata length limit.
- `ING-R15` A write request exceeding configured body or in-flight byte limits is rejected before parsing or sharding completes.

**Stories:**
- `ING-UC01` [P1] Tenant pushes metrics through remote write and gets per-series validation feedback (ING-R01, ING-R02, ING-R04, ING-R05)
  - Given a valid tenant header and well-formed series, when the push arrives, then samples are sharded to ingesters and an OK response is returned
  - Given a series with a label value over the limit, when pushed, then the series is discarded, counted under its reason and the first error is returned
  - Given a request without a tenant header, when pushed, then it is rejected before any sample is processed
- `ING-UC02` [P1] High-availability Prometheus pair pushes the same series (ING-R08)
  - Given two replicas tagged with the same cluster label and different replica labels, when both push, then only the accepted replica's samples are stored
  - Given the accepted replica stops sending for longer than the failover timeout, when the other replica pushes, then it becomes accepted and its samples are stored
- `ING-UC03` [P1] Tenant bursts beyond its ingestion rate limit (ING-R06, ING-R07)
  - Given a tenant rate of 10000 samples per second, when a request pushes more than the burst allowance, then the request is rejected as rate limited
  - Given the tenant already tracks its series maximum, when a request introduces new series, then only the new series are rejected
- `ING-UC04` [P2] Operator enables ingest storage for durability (ING-R10)
  - Given ingest storage enabled, when a push arrives, then the write is appended to the partition log and ingesters consume it asynchronously
- `ING-UC05` [P3] Tenant sends duplicate series inside one request (ING-R11)
  - Given two series with identical labels and created timestamp in one request, when merge is enabled, then their samples are merged and duplicates counted as discarded

## tenancy (TEN) - Tenant identity resolution, per-tenant limit overrides, tenant federation across multiple org IDs and administrative tenant deletion lifecycle.
- **Tenant**: id, limits, federation, deletion_mark
- **TenantLimitOverrides**: ingestion_rate, max_global_series_per_user, compactor_blocks_retention_period, query_limits
- **TenantDeletionMark**: tenant_id, marked_at, cleanup_completed
- States Tenant: active -> marked_for_deletion -> deleted
- States TenantLimitOverrides: default -> overridden | reset_to_default
- `TEN-R01` Every tenant-scoped operation resolves the tenant from the scope organization header, and a missing or empty tenant is rejected.
- `TEN-R02` When tenant federation is enabled, a request may carry several tenant IDs separated by a delimiter, and the number of IDs is capped by a configurable maximum.
- `TEN-R03` With federation disabled, a request carrying more than one tenant ID is rejected.
- `TEN-R04` Per-tenant limits override the compiled defaults through a runtime-overridable configuration, and each tenant falls back to defaults for unset fields.
- `TEN-R05` A tenant's active series, received series and discarded samples are tracked separately so usage and quota decisions use per-tenant counters.
- `TEN-R06` Cost attribution labels configured per tenant are extracted from incoming series and their cardinality is capped by a per-tenant maximum.
- `TEN-R07` Marking a tenant for deletion writes a deletion mark in blocks storage; the tenant's blocks are then removed according to retention and cleanup delays.
- `TEN-R08` After the last block of a deleted tenant is removed, a further cleanup delay elapses before marker and debug files are purged.
- `TEN-R09` A federated tenant request executes the operation once per tenant and merges the results, applying each tenant's own limits during evaluation.
- `TEN-R10` Tenant-specific compactor enablement lists can restrict which tenants a compactor instance is allowed to process.

**Stories:**
- `TEN-UC01` [P1] Operator applies stricter ingestion limits to one tenant (TEN-R04, TEN-R05)
  - Given a runtime override lowering ingestion rate for tenant acme, when acme pushes beyond it, then only acme's requests are rejected
  - Given the override is removed, when acme pushes, then the default limit applies again
- `TEN-UC02` [P1] Federated query spans two tenants (TEN-R02, TEN-R09)
  - Given federation enabled with max tenants 2, when a query carries tenant-a|tenant-b, then results from both tenants are merged
  - Given three tenant IDs, when the query arrives, then it is rejected for exceeding the maximum
- `TEN-UC03` [P2] Operator deletes a tenant's data (TEN-R07, TEN-R08)
  - Given tenant evil marked for deletion, when the compactor runs, then its blocks are deleted per retention rules
  - Given all blocks gone, when the tenant cleanup delay elapses, then marker files are removed

## storage (STO) - Block lifecycle from ingester head compaction through store-gateway serving to compactor jobs, retention marking and deletion in object storage.
- **Block**: id, tenant_id, time_range, source, deletion_mark
- **CompactionJob**: tenant_id, level, source_blocks, status
- **BucketIndex**: tenant_id, blocks, deletion_marks
- **RetentionPolicy**: tenant_id, retention_period
- States Block: head -> uploaded -> compacting -> compacted | marked_for_deletion -> deleted
- States CompactionJob: planned -> running -> succeeded | failed | retrying
- `STO-R01` When an ingester's in-memory head is compacted, the resulting block covers a fixed time range (2 hours by default) and is uploaded to the tenant's prefix in object storage.
- `STO-R02` The compactor plans jobs that merge blocks covering consecutive ranges drawn from a configured list of block ranges, each range divisible by the previous one.
- `STO-R03` The default block range ladder is 2 hours, then 12 hours, then 24 hours, producing progressively larger compacted blocks.
- `STO-R04` First-level compaction of freshly uploaded blocks waits a configured period (25 minutes by default) so all ingester replicas can upload their copies first.
- `STO-R05` Blocks containing only out-of-order samples wait a shorter dedicated period before compaction and can be compacted separately via an external label.
- `STO-R06` A compaction job that fails is retried a configurable number of times within the same run before being abandoned until the next cycle.
- `STO-R07` Blocks whose max time is more recent than the wait-period threshold are skipped by first-level compaction to avoid compacting blocks that may still receive late data.
- `STO-R08` Per-tenant retention marks every block whose newest sample is older than the tenant's retention period for deletion; a zero retention disables it.
- `STO-R09` A block marked for deletion is physically removed only after a configured deletion delay (12 hours by default), giving a grace window.
- `STO-R10` The blocks cleaner periodically rebuilds each tenant's bucket index listing blocks and deletion marks, and partial uploads without a deletion marker are repaired.
- `STO-R11` Compactor instances shard tenants through a ring so each tenant is compacted by exactly one instance at a time, honoring enabled and disabled tenant lists.
- `STO-R12` The store-gateway serves queries only for blocks present in the bucket index and not marked for deletion, loading block indexes on demand.
- `STO-R13` A block whose symbol table exceeds the configured threshold after compaction is marked no-compact so it is not fed into further compaction rounds.
- `STO-R14` Compaction concurrency and per-tenant max compaction time bound how many jobs run at once and how long a single tenant may occupy a compaction cycle.

**Stories:**
- `STO-UC01` [P1] Fresh samples become queryable persisted blocks (STO-R01, STO-R04, STO-R12)
  - Given samples ingested into the head, when head compaction finishes, then a 2h block is uploaded and becomes visible to the store-gateway
  - Given a block uploaded 5 minutes ago, when compaction runs, then it is skipped until the wait period elapses
- `STO-UC02` [P1] Compactor reduces block count over time (STO-R02, STO-R03, STO-R06)
  - Given 2h blocks for a tenant, when the compactor runs, then it produces 12h blocks, and later 24h blocks
  - Given a job fails mid-compaction, when retries remain, then it is retried within the same run
- `STO-UC03` [P1] Operator enforces per-tenant retention (STO-R08, STO-R09)
  - Given retention of 30d for tenant acme, when blocks age past it, then they are marked and physically deleted after the deletion delay
- `STO-UC04` [P2] Operator deletes a whole tenant (STO-R10, STO-R11)
  - Given tenant marked for deletion, when the cleaner runs, then all its blocks are removed and the bucket index reflects it

## rules (RUL) - Per-tenant rule groups synced from object storage, evaluated on a schedule by shard-assigned rulers, with recording results written back and alerts notified to Alertmanager.
- **RuleGroup**: tenant_id, name, interval, rules, last_evaluation
- **AlertingRule**: expr, for_duration, labels, annotations
- **RecordingRule**: record, expr, labels
- **RuleNamespace**: tenant_id, groups
- States RuleGroup: synced -> evaluating -> paused | removed
- States AlertingRule: inactive -> pending -> firing
- `RUL-R01` Rule groups are stored per tenant in object storage and each ruler instance syncs only the groups its ring shard owns.
- `RUL-R02` A rule group is evaluated at its own interval, defaulting to the ruler-wide evaluation interval when unset.
- `RUL-R03` A recording rule evaluates its expression and writes the resulting series back through the distributor under the owning tenant.
- `RUL-R04` An alerting rule fires an alert to Alertmanager when its expression matches, carrying the tenant identity and expanded label and annotation templates.
- `RUL-R05` An alert remains pending until its condition holds continuously for the configured for duration, then fires; it resolves when the condition stops.
- `RUL-R06` After a ruler restart, pending and firing state is restored within a grace period bounded by an outage tolerance, so for durations are not restarted.
- `RUL-R07` Rulers re-sync configured rule groups from storage on a poll interval and immediately after ring membership changes, debouncing bursts of ring churn.
- `RUL-R08` A ruler leaving the ring on shutdown keeps evaluating its groups for a configurable handover period so peers can take over without skipping evaluations.
- `RUL-R09` When tenant federation is enabled, a rule group may declare source tenants and evaluate its expression across all of them merged; with federation disabled such groups are skipped.
- `RUL-R10` Notifications to Alertmanager are queued with bounded capacity and sent in batches under a timeout, with failed sends retried after a resend delay.
- `RUL-R11` Rules whose metric or label names violate the tenant's name-validation scheme are rejected at sync or evaluation time.
- `RUL-R12` Ruler evaluation queries are subject to the same per-tenant query limits as regular queries, including chunk and lookback caps.
- `RUL-R13` Independent rules whose last runtime exceeded a configurable fraction of the interval may be evaluated concurrently up to a configured limit.

**Stories:**
- `RUL-UC01` [P1] Tenant records an expensive query on a schedule (RUL-R01, RUL-R02, RUL-R03)
  - Given a recording rule group synced for tenant acme, when its interval elapses, then the record series is written back as acme's metrics
  - Given two ruler replicas, when the ring assigns a group to one, then only that ruler evaluates it
- `RUL-UC02` [P1] Alert rule notifies Alertmanager after sustained condition (RUL-R04, RUL-R05, RUL-R10)
  - Given an alert with for 5m, when the condition holds for 5m, then a notification is queued to Alertmanager tagged with the tenant
  - Given the condition stops before 5m, when evaluation continues, then no notification is sent
- `RUL-UC03` [P2] Ruler restarts without losing alert state (RUL-R06, RUL-R07)
  - Given a firing alert, when its ruler restarts within the grace period, then the alert restores its firing state instead of restarting pending
- `RUL-UC04` [P2] Federated rule group aggregates multiple tenants (RUL-R09)
  - Given federation enabled and a group listing source tenants a and b, when evaluated, then the expression sees merged series from both
  - Given federation disabled, when a federated group exists, then it is skipped during evaluation
- `RUL-UC05` [P3] Graceful ruler shutdown hands over evaluations (RUL-R08)
  - Given a ruler leaving the ring, when shutdown begins, then it keeps evaluating for the handover period until peers pick up the groups

## query (QRY) - Read path where the query-frontend splits and caches requests, queriers fan out to ingesters and store-gateways under per-tenant limits, and results are merged and returned.
- **QueryRequest**: tenant_id, query, time_range, step, shard_count
- **QuerySplit**: interval, shard, cache_key
- **QueryResult**: series, stats
- **QueryLimit**: max_chunks_per_query, max_fetched_series_per_query, max_blocks_per_store_request, max_query_lookback, max_query_parallelism
- **BlockIndex**: tenant_id, block_id, loaded
- States QueryRequest: received -> split -> dispatched -> merged -> cached | rejected | limited
- States BlockIndex: unloaded -> loading -> loaded | evicted
- `QRY-R01` The query-frontend splits range queries into sub-queries by time interval and PromQL-sharded queries by shard count, then merges the partial results.
- `QRY-R02` A single query fans out to ingesters for in-memory head data and to store-gateways for persisted blocks, merging series from both sources.
- `QRY-R03` A query fetching more chunks than the per-tenant chunk limit, or more series or bytes than configured, is rejected or truncated according to the enforced limit.
- `QRY-R04` Requests asking for data older than the tenant's max query lookback are clamped to the allowed window instead of failing, when the limit is configured.
- `QRY-R05` A store-gateway request references at most the configured number of blocks per call, splitting larger fan-outs into multiple requests.
- `QRY-R06` The number of split or partial sub-queries scheduled in parallel for one input query is capped by the tenant's max query parallelism.
- `QRY-R07` Identical queries are served from the results cache when enabled, keyed by tenant, query and time parameters, with cache TTL configurable per tenant.
- `QRY-R08` Instant, range and remote-read queries all enforce the tenant's retention boundary so data older than retention is never returned.
- `QRY-R09` Store-gateways load block indexes lazily on first access and keep them cached until memory pressure or index changes evict them.
- `QRY-R10` A query against a tenant with federation enabled merges results across all tenant IDs carried in the request, applying per-tenant limits independently.
- `QRY-R11` Metadata queries for series, label names and label values are served by dedicated paths honoring the same lookback and tenant scoping.
- `QRY-R12` Querier workers pull evaluation work from a scheduler queue so frontend replicas stay stateless and work is distributed across the querier pool.

**Stories:**
- `QRY-UC01` [P1] Tenant runs a range query spanning head and block data (QRY-R01, QRY-R02)
  - Given a 7-day range query, when the frontend splits it, then sub-queries run in parallel and merge into one result covering ingester and block data
- `QRY-UC02` [P1] Oversized query is bounded by tenant limits (QRY-R03, QRY-R05, QRY-R06)
  - Given a query estimated to fetch too many chunks, when executed, then it is rejected under the chunk limit
  - Given a store request needing 50 blocks, when max per request is 20, then it is split into multiple gateway calls
- `QRY-UC03` [P2] Cached repeat query returns fast (QRY-R07)
  - Given an identical range query repeated within TTL, when issued again, then the cached result is returned without re-evaluation
- `QRY-UC04` [P2] Federated query merges tenants (QRY-R10)
  - Given federation enabled, when a query carries two tenant IDs, then results from both are merged
- `QRY-UC05` [P3] Lookback clamps old queries (QRY-R04, QRY-R08)
  - Given max query lookback of 30d, when a query asks for 90d, then only the last 30d is queried

## Non-functional
- `NF01` Per-tenant ingestion is rate limited in samples per second with a burst allowance, defaulting to 10000 samples per second and 200000 burst samples.
- `NF02` Blocks are compacted through a configurable range ladder whose defaults are 2h, 12h and 24h, and each range must be divisible by the previous one.
- `NF03` Queries are bounded by per-tenant limits on fetched chunks (default 2,000,000), fetched series and bytes, blocks per store request (default 20) and parallelism (default 14).
- `NF04` Every tenant-scoped metric, log line and error is attributable to the resolved tenant ID, enabling per-tenant usage accounting and quota enforcement.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream grafana/mimir at commit 8f8acadff70b8da810544877bb484d8c87b29469 on branch main.
- `A02` Coverage targets the single-binary/all microservices deployment of the core write, read, compaction and ruler paths; auxiliary tooling is out of scope.
- `A03` Access control is modeled as tenant scoping via the scope organization header; TLS, auth proxies and multi-org SSO are deployment concerns.

## Constraints
- **team**: single upstream open-source project; spec describes existing behavior, not a planned build
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['object storage', 'kafka-compatible ingest storage', 'memberlist gossip rings', 'memcached']
- **infra_forbidden**: ['per-tenant dedicated databases', 'synchronous cross-tenant transactions']

## Technical plan
- **ingest**: distributor -> ingester ring via memberlist gossip with HA replica dedup
- **storage**: TSDB blocks in object storage with compaction ladder (2h, 12h, 24h) and store-gateway + bucket index
- **query**: query-frontend splits and caches queries; queriers read ingesters and blocks
- **rules**: ruler evaluates recording and alerting rules per tenant
- **tenancy**: tenant ID resolved at the distributor; per-tenant limits on ingestion, series and queries
- **cache**: memcached for query results, chunk references and metadata
- `D01` Ring-based replication with HA pairs and deduplication
  - because: NF01 per-tenant rate limits plus constraints.infra_forbidden (no per-tenant dedicated databases) force shared ingester storage
  - rejected: per-tenant sharded stores
  - accepted_loss: duplicate samples across HA replicas need dedup logic
  - revisit_when: exactly-once ingest becomes a hard requirement
- `D02` Immutable TSDB blocks in object storage with a compaction ladder
  - because: NF02 range ladder defaults 2h/12h/24h and each range must divide the previous; constraints.infra_allowed lists object storage
  - rejected: local-disk-only TSDB
  - accepted_loss: query fan-out to store-gateways adds latency
  - revisit_when: latency SLAs drop below the smallest block range
- `D03` Tenant ID resolved once at the distributor and enforced everywhere
  - because: NF04 every metric, log line and error attributable to tenant ID for quota accounting
  - rejected: trusted tenant header passed through to storage
  - accepted_loss: auth layer must resolve and validate tenant per request
  - revisit_when: multi-tenant federation changes the trust model
- `D04` Ruler evaluates rules per tenant and forwards alerts to Alertmanager
  - because: rules are tenant-scoped like all other resources
  - rejected: client-side or per-querier rule evaluation
  - accepted_loss: ruler needs HA to avoid double-firing
  - revisit_when: tenant-managed rule volume grows

## Data model
- **WriteRequest**: protocol, tenant_id, timeseries, metadata, exemplars
  - timeseries -> Series (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **Series**: labels, samples, native_histograms, exemplars
- **ValidationResult**: rejected_samples, first_error, discarded_reasons
- **TenantLimit**: ingestion_rate, ingestion_burst_size, max_global_series_per_user, out_of_order_window, creation_grace_period
- **HAReplica**: cluster, replica, accepted, last_seen
- **QueryRequest**: tenant_id, query, time_range, step, shard_count
  - tenant_id -> Tenant (many-to-one)
  - shard_count -> QuerySplit (one-to-many)
- **QuerySplit**: interval, shard, cache_key
- **QueryResult**: series, stats
- **QueryLimit**: max_chunks_per_query, max_fetched_series_per_query, max_blocks_per_store_request, max_query_lookback, max_query_parallelism
- **BlockIndex**: tenant_id, block_id, loaded
  - block_id -> Block (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **RuleGroup**: tenant_id, name, interval, rules, last_evaluation
  - tenant_id -> Tenant (many-to-one)
  - rules -> AlertingRule (one-to-many)
  - rules -> RecordingRule (one-to-many)
- **AlertingRule**: expr, for_duration, labels, annotations
  - rules -> RuleGroup (many-to-one)
- **RecordingRule**: record, expr, labels
  - rules -> RuleGroup (many-to-one)
- **RuleNamespace**: tenant_id, groups
  - tenant_id -> Tenant (many-to-one)
  - groups -> RuleGroup (one-to-many)
- **Block**: id, tenant_id, time_range, source, deletion_mark
  - tenant_id -> Tenant (many-to-one)
  - id -> CompactionJob (one-to-many)
- **CompactionJob**: tenant_id, level, source_blocks, status
  - tenant_id -> Tenant (many-to-one)
  - source_blocks -> Block (many-to-many)
- **BucketIndex**: tenant_id, blocks, deletion_marks
  - tenant_id -> Tenant (many-to-one)
- **RetentionPolicy**: tenant_id, retention_period
  - tenant_id -> Tenant (many-to-one)
- **Tenant**: id, limits, federation, deletion_mark
  - limits -> TenantLimit (one-to-one)
  - id -> TenantDeletionMark (one-to-many)
  - tenant_id -> RetentionPolicy (one-to-many)
  - tenant_id -> Block (one-to-many)
  - tenant_id -> RuleNamespace (one-to-many)
- **TenantLimitOverrides**: ingestion_rate, max_global_series_per_user, compactor_blocks_retention_period, query_limits
- **TenantDeletionMark**: tenant_id, marked_at, cleanup_completed
  - tenant_id -> Tenant (many-to-one)

## Contracts
- Contract `remote-write` [queue] ['prometheus', 'otel-collectors'] -> ingestion (ING-R01, ING-R02, ING-R03, ING-R04, ING-R05, ING-R06, ING-R07, ING-R08, ING-R09, ING-R10, ING-R11, ING-R12, ING-R13, ING-R14, ING-R15)
  - idempotency: HA replica pairs dedup identical samples; out-of-order window bounds reordering
  - on_failure: rejected samples reported per-series; client retries within rate limits
- Contract `query-promql` [http] grafana -> query (QRY-R01, QRY-R02, QRY-R03, QRY-R04, QRY-R05, QRY-R06, QRY-R07, QRY-R08, QRY-R09, QRY-R10, QRY-R11, QRY-R12)
  - idempotency: queries bounded by per-tenant chunk/series/bytes/parallelism limits (NF03)
  - on_failure: limit breach returns partial stats or error; splits retried independently
- Contract `store-blocks` [queue] storage -> object-storage (STO-R01, STO-R02, STO-R03, STO-R04, STO-R05, STO-R06, STO-R07, STO-R08, STO-R09, STO-R10, STO-R11, STO-R12, STO-R13, STO-R14)
  - idempotency: block upload idempotent by block ID; deletion marks respected
  - on_failure: compaction job retries; failed uploads retried by store-gateway
- Contract `evaluate-rules` [job] rules -> alertmanager (RUL-R01, RUL-R02, RUL-R03, RUL-R04, RUL-R05, RUL-R06, RUL-R07, RUL-R08, RUL-R09, RUL-R10, RUL-R11, RUL-R12, RUL-R13)
  - idempotency: rule groups evaluated on interval; alerts carry group labels
  - on_failure: failed evaluation retried next interval; ruler failover via replication
- Contract `resolve-tenant` [http] tenancy -> ingestion -> query -> storage (TEN-R01, TEN-R02, TEN-R03, TEN-R04, TEN-R05, TEN-R06, TEN-R07, TEN-R08, TEN-R09, TEN-R10)
  - idempotency: tenant limits cached per tenant; overrides versioned
  - on_failure: unknown tenant rejected; deletion-marked tenant drains then purges

---
Gate status: OK
