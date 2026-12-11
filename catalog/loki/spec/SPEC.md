# Spec (generated; do not edit)

**Multi-tenant log aggregation server that accepts timestamped log streams, stores them as compressed chunks indexed by labels and serves LogQL queries.**  (size L)

**Users:** log_producer: Client application or shipper agent that pushes log streams to the ingestion API; log_consumer: Engineer or tool (Grafana, LogCLI) issuing LogQL queries and reading log and metric results; operator: Engineer who runs the cluster and configures storage, limits, compaction and rulers; tenant_admin: Organization owner whose tenant data and limits are isolated from other tenants

**Scope:** push API: protobuf/snappy stream ingestion, label and entry validation, per-tenant rate and cardinality limits; distributor sharding of streams across ingesters by consistent hashing with replication and quorum writes; ingester in-memory chunking, WAL checkpointing, periodic flush and stream lifecycle; chunk encoding and compression, index layouts (boltdb-shipper, TSDB), compaction and object-storage layout; retention and deletion: delete requests applied at compaction and per-tenant retention periods; LogQL query path: index resolution, chunk fetching, result limits, tailing and metadata endpoints; ruler: per-tenant recording and alerting rules evaluated over LogQL with notifications to integrations; multi-tenant isolation via tenant header and per-tenant runtime overrides

**Out of scope:** LogQL language grammar, parser and function semantics beyond the query pipeline contract; Grafana UI, LogCLI client experience and any frontend rendering; Alertmanager routing, silences and notification delivery after a rule fires; Authentication providers, TLS termination and reverse-proxy concerns (tenant header is trusted input); Object-store SDK details for S3, GCS, Azure and filesystem backends; Experimental ingest-storage/kafka ingestion path and the dataobj engine internals; Bloom filter gateway internals beyond their role in accelerating queries

## ingestion (ING) - Push API validation, per-tenant ingestion limits, stream identity and distributor sharding to ingesters with replication.
- **PushRequest**: tenant_id, streams, payload_encoding
- **Stream**: labels, fingerprint, entries, structured_metadata
- **LogEntry**: timestamp_ns, line, structured_metadata
- **DistributorRing**: ingesters, replication_factor, healthy_count
- **TenantLimiter**: ingestion_rate_mb, per_stream_rate_limit, max_streams
- States Stream: new -> active -> flushed | expired
- States PushRequest: received -> validated -> sharded -> acknowledged | rejected
- `ING-R01` The push endpoint accepts snappy-compressed protobuf PushRequests carrying per-tenant streams of timestamped entries.
- `ING-R02` A stream label set must be non-empty, contain at most max_label_names_per_series pairs (default 15) and use valid label names.
- `ING-R03` Label values longer than max_label_value_length (default 2048) are rejected, and the same bound applies to metric names.
- `ING-R04` Log lines exceeding max_line_size are rejected, or truncated with a configured suffix when max_line_size_truncate is enabled.
- `ING-R05` Entries older than reject_old_samples_max_age (default 7d) are rejected when reject_old_samples is enabled.
- `ING-R06` Each tenant is limited to ingestion_rate_mb (default 4 MB/s) including structured metadata size, with a burst allowance.
- `ING-R07` per_stream_rate_limit and per_stream_rate_limit_burst cap the byte rate of each individual stream and reject streams that exceed them.
- `ING-R08` max_global_streams_per_user (default 5000) caps active streams per tenant; each ingester receives a dynamic local share scaled by replication factor and healthy ingester count.
- `ING-R09` The distributor hashes each stream by tenant plus sorted labels onto a consistent-hash ring and writes to replication_factor ingesters (default 3).
- `ING-R10` A push is acknowledged only when a quorum of the stream's replicas accepts it; partial failures are returned as per-stream errors.
- `ING-R11` Validation failures return HTTP 400, 413 or 429 with per-stream detail so senders can retry or drop only the offending entries.
- `ING-R12` Structured metadata key-value pairs on entries are validated like labels and counted toward the tenant's ingestion rate.

**Stories:**
- `ING-UC01` [P1] Log producer pushes a batch of streams and the distributor validates, rate-limits and shards them to ingesters (ING-R01, ING-R02, ING-R06, ING-R09, ING-R10)
  - Given a valid push for tenant A, when the distributor validates it, then each stream is hashed to its replica set and written with quorum
  - Given a stream exceeding the per-tenant rate limit, when the push arrives, then the request is rejected with a rate-limit error
- `ING-UC02` [P1] Oversized or malformed entries are rejected without dropping the rest of the batch (ING-R03, ING-R04, ING-R05, ING-R11)
  - Given one line longer than max_line_size, when truncation is disabled, then that entry is rejected and the response reports the stream error
  - Given an entry older than reject_old_samples_max_age, when reject_old_samples is on, then the entry is rejected while newer entries in the same push are accepted
- `ING-UC03` [P2] A noisy single stream cannot exhaust a tenant's ingestion budget (ING-R07, ING-R08, ING-R12)
  - Given per-stream rate limiting configured, when one stream exceeds its burst, then that stream is throttled independently of other streams
  - Given max_global_streams_per_user reached, when a new stream fingerprint appears, then the push is rejected until streams expire

## storage (STB) - Ingester chunk lifecycle, WAL checkpointing, chunk compression, index layouts, compaction, retention and deletion.
- **LogChunk**: stream_fingerprint, from, through, blocks, compressed_bytes
- **ChunkBlock**: encoding, min_time, max_time, entries
- **IndexTable**: period, tenant_id, stream_fingerprints, chunk_references, deleted
- **DeleteRequest**: tenant_id, selector, start_time, end_time
- **Compactor**: ring_members, retention_enabled, delete_request_store
- States LogChunk: open -> full -> flushed -> compacted | deleted
- States DeleteRequest: received -> pending -> applied | expired
- `STB-R01` Ingester chunks flush when they reach the target compressed size (default about 1.5 MB), the chunk idle period or the maximum chunk age.
- `STB-R02` Chunk blocks are compressed with a selectable encoding such as snappy, gzip, lz4 or zstd and decompressed transparently at query time.
- `STB-R03` Unflushed chunks are checkpointed to a WAL so ingester restarts replay accepted writes instead of losing them.
- `STB-R04` Index entries map stream fingerprints and labels to chunk references inside bounded time periods; supported layouts include boltdb-shipper and TSDB.
- `STB-R05` Flushed chunks are uploaded to object storage under period-partitioned paths together with their index entries.
- `STB-R06` The compactor merges per-period index tables into compacted tables and applies pending delete requests during the same cycle.
- `STB-R07` A delete request stores a stream selector and time range; matching entries are removed when the compactor applies it, not at request time.
- `STB-R08` Retention deletes whole index periods older than the tenant's retention period together with their chunks.
- `STB-R09` Queries resolve streams through the index and fetch only referenced chunks; object storage is never scanned for entries.
- `STB-R10` Chunk and index caches are tenant-scoped and keyed by stream and time range; misses fall through to storage.
- `STB-R11` Ordered index layouts require sorted writes while unordered layouts tolerate out-of-order arrivals at the cost of heavier compaction.

**Stories:**
- `STB-UC01` [P1] Ingested entries accumulate in memory, survive restarts and flush to durable chunk storage (STB-R01, STB-R02, STB-R03, STB-R05)
  - Given entries appended to a stream, when the chunk reaches target size or idle time, then it is compressed, checkpointed and uploaded with its index entries
  - Given an ingester restart with unflushed chunks, when it recovers, then the WAL replays the buffered entries before serving queries
- `STB-UC02` [P1] Operator deletes sensitive logs and compactor applies the deletion (STB-R06, STB-R07, STB-R09)
  - Given a delete request for a selector and time range, when the next compaction runs, then matching entries stop appearing in query results
  - Given a query after deletion, when the index is consulted, then deleted chunk references are skipped
- `STB-UC03` [P2] Old data expires automatically under per-tenant retention (STB-R08, STB-R11)
  - Given a tenant retention of 30 days, when a period boundary passes, then the compactor deletes index periods and chunks older than the cutoff

## querying (QRY) - LogQL query execution over index and chunks, result limits, tailing, metadata endpoints and querier fan-out.
- **LogQLQuery**: expression, start, end, step, direction
- **QueryRange**: start_time, end_time, limit
- **Querier**: query_scheduler, ingester_clients, store_clients
- **IndexGateway**: ring_members, period_cache
- **TailSession**: since, filters, live_entries
- States LogQLQuery: received -> parsed -> index_resolved -> chunks_fetched -> evaluated -> returned | failed
- States TailSession: open -> catching_up -> live | closed
- `QRY-R01` Instant and range queries carry a LogQL expression plus a time window bounded by max_query_length (default 721h).
- `QRY-R02` Before fetching data the querier resolves the stream selector against the index for each bounded period intersecting the range.
- `QRY-R03` At most max_entries_limit_per_query log entries (default 5000) are returned per query regardless of matches found.
- `QRY-R04` Range queries evaluate the expression at each step across the window; instant queries evaluate once at the given time.
- `QRY-R05` Labels, series and cardinality endpoints return stream metadata derived from the index without downloading chunk contents.
- `QRY-R06` Tail queries first replay recent stored entries then stream new entries live from ingesters until the session closes.
- `QRY-R07` Pipeline stages such as label parsing, filtering and line formatting run per entry after fetch and before the result limit applies.
- `QRY-R08` Metric queries evaluate range-vector aggregations over fetched log streams and respect per-query timeouts.
- `QRY-R09` The query frontend splits large ranges across queriers by time and merges results ordered by stream and timestamp.
- `QRY-R10` Chunk and index lookups are cached per tenant; cache misses fall through to the store and ingesters.
- `QRY-R11` Structured metadata attached to entries is returned with each entry and is usable inside LogQL expressions.

**Stories:**
- `QRY-UC01` [P1] Consumer runs a LogQL range query and receives bounded log entries (QRY-R01, QRY-R02, QRY-R03, QRY-R09)
  - Given a valid selector and 24h range, when the query executes, then index periods are resolved, chunks fetched and at most max_entries_limit_per_query entries returned
  - Given a range longer than max_query_length, when the request arrives, then it is rejected before any data is fetched
- `QRY-UC02` [P1] Consumer tails live logs for a stream selector (QRY-R06, QRY-R07, QRY-R11)
  - Given an open tail session, when new entries are appended to matching streams, then they stream back in near real time with structured metadata
  - Given pipeline filters in the tail expression, when an entry does not match, then it is dropped before reaching the consumer
- `QRY-UC03` [P2] Consumer inspects stream cardinality without fetching logs (QRY-R05)
  - Given a labels endpoint call for a tenant, when it executes, then it returns label names and values derived from the index only

## rules (RUL) - Per-tenant ruler that stores, schedules and evaluates LogQL recording and alerting rules and emits notifications.
- **LokiRule**: name, rule_type, expr, for_duration, interval, labels, annotations, namespace
- **RuleGroup**: tenant_id, namespace, interval, rules
- **AlertInstance**: labels, annotations, state, starts_at, ends_at
- **RulerStorage**: backend, tenant_prefixes
- **EvaluationResult**: rule_id, evaluated_at, samples, error
- States AlertInstance: inactive -> pending -> firing | resolved
- States LokiRule: stored -> scheduled -> evaluated -> disabled | deleted
- `RUL-R01` Rules are stored per tenant in ruler storage as documents grouped by namespace with a group evaluation interval.
- `RUL-R02` Recording rules evaluate a LogQL metric expression on schedule and write the result back to Loki as new streams.
- `RUL-R03` Alerting rules evaluate a LogQL expression that must return a vector; while the condition holds for the for duration an alert enters pending then firing.
- `RUL-R04` Firing alerts carry the rule's configured labels and annotations and are dispatched to configured notification integrations such as Alertmanager.
- `RUL-R05` Rule evaluations are jittered so tenants do not all evaluate at the same instant.
- `RUL-R06` A failing rule evaluation is recorded as an error for that rule without blocking other rules in the group.
- `RUL-R07` Pending alert state tracks when the condition first became true so the for duration is honored across evaluations.
- `RUL-R08` Alert state transitions follow pending to firing when the condition persists, and back to resolved when it clears.
- `RUL-R09` Each tenant's rules evaluate only against that tenant's streams; rule groups never cross tenant boundaries.
- `RUL-R10` Rules with an unset interval inherit the group's evaluation interval.
- `RUL-R11` Deleting a rule stops its evaluation and discards its pending alert state.

**Stories:**
- `RUL-UC01` [P1] Tenant defines a recording rule that materializes a metric from logs (RUL-R01, RUL-R02, RUL-R10)
  - Given a recording rule in a group, when the interval elapses, then the LogQL metric expression is evaluated and results are written as log-derived metric streams
  - Given a rule without its own interval, when the group evaluates, then the group interval is used
- `RUL-UC02` [P1] Tenant defines an alerting rule that notifies when error rate stays high (RUL-R03, RUL-R04, RUL-R07, RUL-R08)
  - Given an alerting rule with for=5m, when the condition holds for 5 minutes, then the alert transitions to firing and is sent to the notification integration
  - Given the condition clears, when the next evaluation runs, then the alert resolves and a resolved notification is emitted
- `RUL-UC03` [P2] One broken rule does not stop the tenant's other rules (RUL-R06, RUL-R11)
  - Given a group with one rule whose query fails, when evaluation runs, then the failure is recorded for that rule and sibling rules still evaluate
  - Given a deleted rule, when the next evaluation runs, then it is no longer scheduled

## tenancy (TEN) - Multi-tenant isolation via tenant header, per-tenant runtime overrides, retention scoping and federated queries.
- **Tenant**: tenant_id, active_streams, retention_period
- **TenantOverrides**: ingestion_limits, query_limits, retention, ruler_config, source
- **FederatedQuery**: requesting_tenant, tenant_list, authorized
- States Tenant: active -> suspended | deleted
- States TenantOverrides: default -> overridden -> reverted | invalid
- `TEN-R01` Every API request carries tenant identity in the X-Scope-OrgID header; requests without it are rejected unless single-tenant mode is configured.
- `TEN-R02` Streams, index entries, chunks, caches and rule groups are namespaced by tenant so one tenant never reads or writes another tenant's data.
- `TEN-R03` Per-tenant overrides for ingestion, query and ruler settings are loaded from runtime configuration and take precedence over global defaults.
- `TEN-R04` Runtime override files are reloaded without restart; an invalid document is rejected while the last valid configuration stays active.
- `TEN-R05` Retention is configured per tenant and the compactor deletes that tenant's index periods and chunks older than the period.
- `TEN-R06` When tenant federation is enabled, a request may carry a pipe-separated list of tenant IDs to query several tenants in one call.
- `TEN-R07` Streams from different tenants with identical label sets remain distinct streams because the tenant ID is part of stream identity.
- `TEN-R08` Usage metrics such as active streams and ingestion rate are tracked per tenant for capacity management.

**Stories:**
- `TEN-UC01` [P1] Two tenants push logs with identical label sets and never see each other's data (TEN-R01, TEN-R02, TEN-R07)
  - Given tenant A and tenant B pushing the same labels, when each queries its own streams, then only its own entries are returned
  - Given a request without a tenant header, when multi-tenancy is enabled, then it is rejected
- `TEN-UC02` [P1] Operator tightens one tenant's limits without restarting the cluster (TEN-R03, TEN-R04, TEN-R05)
  - Given a runtime override lowering tenant A's ingestion rate, when the file reloads, then subsequent pushes for A are limited while other tenants keep defaults
  - Given tenant A retention set to 7 days, when compaction runs, then only A's data older than 7 days is deleted
- `TEN-UC03` [P2] Federated query spans several tenants in one request (TEN-R06, TEN-R02)
  - Given federation enabled and a valid tenant list, when a query names tenants A and B, then results from both tenants are merged under their tenant labels

## Non-functional
- `NF01` Distributor ingestion is rate-limited per tenant to ingestion_rate_mb, default 4 MB/s, with a burst allowance.
- `NF02` A tenant is capped at max_global_streams_per_user active streams, default 5000, divided across ingesters by replication factor.
- `NF03` Ingester chunks target a compressed size near 1.5 MB and flush on idle time, age or size so per-stream memory stays bounded.
- `NF04` Query results are bounded by max_entries_limit_per_query (default 5000) and query range by max_query_length (default 721h).

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream grafana/loki at commit a51d8c451060cb3bb9e04e9bc4e159a6079eb22d on branch main.
- `A02` Coverage targets the classic distributor/ingester push path and ruler; the experimental ingest-storage and dataobj engines are out of scope.
- `A03` Tenant identity arrives via the X-Scope-OrgID header and is treated as authenticated by the deployment, matching upstream behavior.

## Constraints
- **team**: Grafana Labs Loki maintainers and open-source contributors
- **deadline**: na: continuously released open-source project
- **budget_monthly**: na: self-hosted open-source deployment; Grafana Cloud is a separate offering
- **infra_allowed**: ['Go services on a single host or cluster', 'object storage (filesystem, S3, GCS, Azure)', 'TSDB index', 'memberlist gossip ring', 'gRPC and HTTP APIs']
- **infra_forbidden**: ['Kafka as mandatory ingestion path', 'relational database as primary log store', 'managed SaaS as sole deployment option']

## Technical plan
- **backend**: Go codebase split into modular services: distributor, ingester, querier, index-gateway, ruler, compactor
- **api**: gRPC and HTTP endpoints; protobuf/snappy push encoding; LogQL query language
- **database**: TSDB index stored as tables in object storage; no relational database in the hot path
- **storage**: compressed log chunks as immutable blocks in filesystem, S3, GCS or Azure blob storage
- **discovery**: memberlist gossip ring for ingester and store-gateway membership
- **ruler**: Prometheus-style rule evaluation producing alert instances per tenant
- `D01` Log data is stored as compressed immutable chunks in object storage with a TSDB index pointing at them
  - because: log volume demands cheap append-only storage; chunks target ~1.5 MB compressed so per-stream memory stays bounded (NF03, STB-R01)
  - rejected: per-stream files on local disks or a relational database as primary store
  - accepted_loss: queries fan out to index gateways and chunk fetchers
  - revisit_when: query latency breaches tenant SLOs at current index sharding
- `D02` Per-tenant ingestion limits are enforced at the distributor before data reaches ingesters
  - because: multi-tenant fairness requires rejecting excess pushes early (NF01, NF02, ING-R05)
  - rejected: enforcing limits only at query time or per-ingester
  - accepted_loss: rejected pushes lose log data by design
  - revisit_when: tenants need burst credits or token-bucket shaping
- `D03` LogQL compiles into chunk iterators over the label index rather than SQL
  - because: label-indexed log semantics (selectors, pipeline stages, aggregations) differ fundamentally from relational queries (QRY-R01, NF04)
  - rejected: delegating query evaluation to a generic SQL engine
  - accepted_loss: the query engine is custom code that must be maintained
  - revisit_when: LogQL feature requests outpace engine development
- `D04` The ruler evaluates LokiRule expressions through the LogQL engine and stores results per tenant
  - because: alerting reuses the query path so rules see exactly what queries see (RUL-R01, RUL-R05)
  - rejected: a separate alerting datastore with its own evaluation semantics
  - accepted_loss: rule results live under tenant prefixes in ruler storage
  - revisit_when: ruler HA or multi-region evaluation becomes required

## Data model
- **PushRequest**: tenant_id, streams, payload_encoding
  - streams -> Stream (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **Stream**: labels, fingerprint, entries, structured_metadata
  - entries -> LogEntry (one-to-many)
  - stream_fingerprint -> LogChunk (one-to-many)
- **LogEntry**: timestamp_ns, line, structured_metadata
  - entries -> Stream (many-to-one)
- **DistributorRing**: ingesters, replication_factor, healthy_count
  - tenant_id -> TenantLimiter (one-to-many)
- **TenantLimiter**: ingestion_rate_mb, per_stream_rate_limit, max_streams
- **LogQLQuery**: expression, start, end, step, direction
  - start -> QueryRange (one-to-one)
  - expression -> Querier (many-to-one)
- **QueryRange**: start_time, end_time, limit
- **Querier**: query_scheduler, ingester_clients, store_clients
  - query_scheduler -> IndexGateway (many-to-one)
  - since -> TailSession (one-to-many)
- **IndexGateway**: ring_members, period_cache
- **TailSession**: since, filters, live_entries
  - live_entries -> LogEntry (one-to-many)
- **LokiRule**: name, rule_type, expr, for_duration, interval, labels, annotations, namespace
  - namespace -> RuleGroup (many-to-one)
  - labels -> AlertInstance (one-to-many)
  - rule_id -> EvaluationResult (one-to-many)
- **RuleGroup**: tenant_id, namespace, interval, rules
  - tenant_id -> Tenant (many-to-one)
  - rules -> LokiRule (one-to-many)
  - tenant_id -> RulerStorage (many-to-one)
- **AlertInstance**: labels, annotations, state, starts_at, ends_at
- **RulerStorage**: backend, tenant_prefixes
  - tenant_prefixes -> Tenant (many-to-one)
- **EvaluationResult**: rule_id, evaluated_at, samples, error
  - rule_id -> LokiRule (many-to-one)
- **LogChunk**: stream_fingerprint, from, through, blocks, compressed_bytes
  - blocks -> ChunkBlock (one-to-many)
  - stream_fingerprints -> IndexTable (one-to-many)
- **ChunkBlock**: encoding, min_time, max_time, entries
  - entries -> LogEntry (one-to-many)
- **IndexTable**: period, tenant_id, stream_fingerprints, chunk_references, deleted
  - tenant_id -> Tenant (many-to-one)
  - chunk_references -> LogChunk (one-to-many)
  - deleted -> DeleteRequest (one-to-many)
- **DeleteRequest**: tenant_id, selector, start_time, end_time
  - tenant_id -> Tenant (many-to-one)
  - delete_request_store -> Compactor (many-to-one)
- **Compactor**: ring_members, retention_enabled, delete_request_store
- **Tenant**: tenant_id, active_streams, retention_period
  - tenant_id -> TenantOverrides (one-to-one)
  - requesting_tenant -> FederatedQuery (one-to-many)
- **TenantOverrides**: ingestion_limits, query_limits, retention, ruler_config, source
  - tenant_id -> Tenant (one-to-one)
- **FederatedQuery**: requesting_tenant, tenant_list, authorized
  - requesting_tenant -> Tenant (many-to-one)

## Contracts
- Contract `log_push` [http] log_producer_ext -> ingestion (ING-R01, ING-R02, ING-R04, ING-R05, ING-R07, ING-R11)
  - idempotency: push requests are validated per stream; retries of the same batch deduplicate on stream fingerprint and entry timestamps (ING-R02, ING-R04)
- Contract `logql_query` [http] log_consumer_ext -> querying (QRY-R01, QRY-R03, QRY-R05, QRY-R08, QRY-R10, QRY-R11)
  - idempotency: queries are read-only and bounded by max_entries_limit_per_query and max_query_length (NF04, QRY-R02)
- Contract `chunk_flush` [job] storage -> object_storage (STB-R01, STB-R02, STB-R03, STB-R04, STB-R07)
  - idempotency: chunks flush once per stream window; WAL replay after restart re-derives the same flush set (NF03, STB-R03)
  - on_failure: unflushed chunks stay in the WAL and ingester memory until a successful flush; object-store errors retry with backoff (STB-R04, STB-R07)
- Contract `rule_evaluation` [job] rules -> querying -> ruler_storage_ext (RUL-R01, RUL-R04, RUL-R05, RUL-R06, RUL-R09, RUL-R11)
  - idempotency: each evaluation records evaluated_at per rule; rerunning an interval recomputes the same samples (RUL-R04, RUL-R07)
  - on_failure: evaluation errors are recorded in EvaluationResult and the next interval retries; alerts keep their last known state (RUL-R06, RUL-R09)
- Contract `delete_compaction` [job] storage -> object_storage (STB-R08, STB-R09, STB-R10, STB-R11)
  - idempotency: delete requests apply per period; compaction is idempotent over already-deleted chunks (STB-R08, STB-R10)
  - on_failure: failed compactions retry on the next cycle; delete markers remain pending until applied (STB-R09, STB-R11)
- Contract `tenant_resolution` [http] tenancy -> ingestion -> querying -> rules (TEN-R01, TEN-R02, TEN-R03, TEN-R05, TEN-R07, TEN-R08)
  - idempotency: tenant identity resolves once per request from the trusted scope header; overrides merge deterministically (TEN-R01, TEN-R03)

---
Gate status: OK
