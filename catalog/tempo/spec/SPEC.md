# Spec (generated; do not edit)

**Distributed tracing backend that ingests OTLP, Jaeger and Zipkin traces, stores them as Parquet blocks in object storage and serves TraceQL search and trace-by-ID queries.**  (size L)

**Users:** trace_producer: Instrumented service or OpenTelemetry Collector that pushes spans through a supported receiver; trace_consumer: Engineer or tool (Grafana, CLI) querying traces by ID, searching with TraceQL or reading derived metrics; operator: Engineer who runs the cluster and configures storage, compaction, generators and overrides; tenant_admin: Organization owner whose traces, limits and derived metrics are isolated from other tenants

**Scope:** OTLP, Jaeger and Zipkin receivers embedded via the OTel collector shim, trace conversion and validation; per-tenant ingestion limits: byte rate with burst, max traces, attribute bytes and creation grace period; distributor sharding of traces to block-builder partitions keyed by trace ID; block-builder WAL, writeable and complete blocks, Parquet encoding and object-storage upload; compactor block merging, block retention and per-tenant overrides; TraceQL trace-by-ID, search and metrics queries with read limits and query budgets; metrics-generator processors (service graphs, span metrics, local blocks) remote-writing derived metrics; live traces store for near-real-time trace inspection; multi-tenant isolation via tenant header and runtime overrides

**Out of scope:** TraceQL grammar, parser and full expression semantics beyond the query pipeline contract; OpenTelemetry Collector receiver internals beyond the enabled protocol set; Grafana/Jaeger UI rendering of traces and trace waterfalls; Upstream sampling decisions; Tempo stores what producers send; Object-store SDK details for S3, GCS, Azure and local backends; Cost-attribution dimensions and experimental span-pruning internals

## ingestion (ING) - OTLP/Jaeger/Zipkin receivers, trace conversion and validation, per-tenant ingestion limits and distributor sharding to block-builders.
- **PushRequest**: tenant_id, traces, protocol
- **Trace**: trace_id, root_span, spans, tenant_id
- **Span**: span_id, trace_id, name, start_time, end_time, attributes, status
- **BlockBuilderRing**: partitions, replication_factor, healthy_count
- **IngestionLimiter**: rate_limit_bytes, burst_size_bytes, max_traces
- States Trace: received -> validated -> partitioned -> persisted | rejected
- States PushRequest: received -> converted -> rate_checked -> sharded -> acknowledged | rejected
- `ING-R01` Tempo embeds OpenTelemetry Collector receivers and accepts traces over OTLP gRPC/HTTP, Jaeger thrift/grpc and Zipkin protocols.
- `ING-R02` Incoming spans are converted into Tempo's internal trace model with intrinsic fields such as service name, span name, duration and status.
- `ING-R03` Span attributes are validated and bounded by max_attribute_bytes; oversized attributes are truncated or the trace rejected per configuration.
- `ING-R04` Ingestion is rate-limited per tenant in bytes per second with a burst allowance, evaluated with a local or global strategy.
- `ING-R05` max_local_traces_per_user and max_global_traces_per_user cap the number of traces a tenant may hold in flight.
- `ING-R06` tenant_shard_size controls how many partitions a tenant's traces spread across; zero uses all available partitions.
- `ING-R07` Spans whose start or end time exceeds the configured creation grace period into the future are discarded.
- `ING-R08` The distributor hashes each trace by trace ID onto block-builder partitions and forwards the trace to its assigned partition.
- `ING-R09` A push is acknowledged after successful handoff to the partition writer; write failures surface as retryable errors to the producer.
- `ING-R10` Unsupported or malformed receiver payloads are rejected with protocol-appropriate error responses.

**Stories:**
- `ING-UC01` [P1] Instrumented service pushes OTLP traces and Tempo shards them to block-builder partitions (ING-R01, ING-R02, ING-R08, ING-R09)
  - Given OTLP spans for tenant A, when the push arrives, then they convert to internal traces and each trace is assigned to a partition by trace ID
  - Given a partition write failure, when the push is processed, then the producer receives a retryable error
- `ING-UC02` [P1] A tenant exceeding its ingestion budget is throttled (ING-R04, ING-R05, ING-R06)
  - Given ingestion_rate_limit_bytes exceeded for a tenant, when a push arrives, then it is rejected until the rate window refills
  - Given max_global_traces_per_user reached, when a new trace arrives, then it is rejected while in-flight traces drain
- `ING-UC03` [P2] Clock-skewed spans beyond the grace period are dropped without poisoning the tenant (ING-R07, ING-R10)
  - Given a span starting beyond now plus creation_grace_period, when it is ingested, then the span is discarded and the rest of the trace proceeds

## storage (STB) - Block-builder WAL and block lifecycle, Parquet encoding, object-storage layout, compaction and retention.
- **WriteableBlock**: tenant_id, trace_count, wal_position, encoding
- **CompleteBlock**: block_id, tenant_id, start_time, end_time, size_bytes, parquet_objects, meta
- **BlockBackend**: backend_type, tenant_index, layout_version
- **CompactionJob**: tenant_id, block_ids, window
- **RetentionPolicy**: tenant_id, block_retention, compaction_window
- States WriteableBlock: open -> flushing -> complete | discarded
- States CompleteBlock: written -> indexed -> compacted | deleted
- `STB-R01` Block-builders keep per-tenant writeable blocks buffered in a WAL so restarts replay unflushed traces.
- `STB-R02` A writeable block is sealed into a complete block when it reaches size or time bounds and uploaded to the configured backend.
- `STB-R03` Complete blocks store traces as Parquet objects with dedicated columns for searchable attributes plus a block meta index.
- `STB-R04` Supported parquet encoding versions coexist; new writes use the configured version while reads handle older versions.
- `STB-R05` Block metadata is registered in a per-tenant index so queries can locate blocks by time range without listing the backend.
- `STB-R06` The compactor merges small blocks within a compaction window to reduce object count and improves query fan-out.
- `STB-R07` Block retention deletes complete blocks older than the tenant's configured retention period.
- `STB-R08` Compaction can be disabled per tenant via overrides while retention still applies.
- `STB-R09` Backend backends include local filesystem, S3, GCS, Azure and S3 Express with the same block layout contract.
- `STB-R10` A tenant index maps tenant IDs to block locations so multi-tenant deployments isolate storage namespaces.

**Stories:**
- `STB-UC01` [P1] Ingested traces accumulate in WAL-backed blocks and flush to durable storage (STB-R01, STB-R02, STB-R03, STB-R05)
  - Given traces written to a tenant block, when the block seals, then it uploads Parquet objects plus meta and registers in the tenant index
  - Given a block-builder restart, when it recovers, then the WAL replays traces that were not yet sealed
- `STB-UC02` [P1] Compactor merges small blocks and retention expires old ones (STB-R06, STB-R07, STB-R08)
  - Given several small complete blocks for a tenant, when the compaction window elapses, then they merge into fewer larger blocks
  - Given block_retention of 7 days, when a block ages past it, then it is deleted from the backend
- `STB-UC03` [P2] Multi-tenant storage keeps block namespaces separate (STB-R09, STB-R10)
  - Given two tenants writing blocks, when a query targets tenant A, then only tenant A's indexed blocks are read

## querying (QRY) - TraceQL trace-by-ID, search and metrics queries, live traces, query-frontend fan-out and per-tenant read limits.
- **TraceQLQuery**: expression, start, end, mode, limit
- **QueryFrontend**: shards, cache, query_budget
- **Querier**: block_fetchers, parquet_engine
- **LiveTraceStore**: recent_traces, tenant_scope
- **SearchAttributes**: name, type, scope
- States TraceQLQuery: received -> parsed -> blocks_selected -> executed -> returned | failed
- States LiveTraceStore: open -> catching_up -> live | closed
- `QRY-R01` Trace-by-ID lookups fetch a single trace across its time range using the trace ID and optional span filters.
- `QRY-R02` TraceQL search queries return matching trace IDs bounded by configurable duration, scanned-bytes and block-count limits.
- `QRY-R03` TraceQL metrics queries aggregate spans into Prometheus-style metrics over a time range with step evaluation.
- `QRY-R04` Intrinsic fields such as service name, span name, duration, status and kind are searchable without dedicated attribute configuration.
- `QRY-R05` Custom span attributes become searchable only when declared as search attributes within their scope.
- `QRY-R06` The query-frontend splits search and metrics queries across queriers by time and merges partial results.
- `QRY-R07` Tag names and tag values endpoints expose searchable attributes derived from block metadata without full trace fetches.
- `QRY-R08` Live traces serve recently ingested traces from the live store before they are queryable in blocks.
- `QRY-R09` Per-tenant read overrides bound max search/metrics duration, max scanned bytes and max blocks per tag-values query.
- `QRY-R10` An optional per-tenant query budget throttles read work measured in estimated bytes per query-frontend.
- `QRY-R11` Returned trace IDs are normalized to 32 lowercase hex characters when the left-pad option is enabled.

**Stories:**
- `QRY-UC01` [P1] Engineer looks up a trace by ID and gets its spans (QRY-R01, QRY-R06)
  - Given a valid trace ID, when the query runs, then blocks covering its time range are fetched and the trace is returned with spans and attributes
  - Given an ID with no matching trace, when the lookup runs, then an empty result is returned without scanning unrelated blocks
- `QRY-UC02` [P1] Engineer searches errors across services with TraceQL (QRY-R02, QRY-R04, QRY-R05, QRY-R09)
  - Given a TraceQL query filtering on status error and a service name, when it executes, then matching trace IDs are returned within the tenant's search limits
  - Given a custom attribute not declared as a search attribute, when queried, then it does not match unless span-level evaluation is used
- `QRY-UC03` [P2] Engineer computes request-rate metrics from spans over TraceQL (QRY-R03, QRY-R10, QRY-R06)
  - Given a TraceQL metrics query with a range and step, when evaluated, then per-step metric samples are returned and merged across queriers
  - Given a tenant query budget enabled, when estimated read bytes exceed the bucket, then the query is rejected or degraded per mode

## metrics-generator (GEN) - Metrics-generator that derives Prometheus metrics from ingested spans via processors and remote-writes them downstream.
- **GeneratorInstance**: tenant_id, ring_member, active_series, active_entities
- **Processor**: processor_type, config, span_filter
- **MetricSeries**: name, labels, value, timestamp
- **RemoteWriteQueue**: endpoint, retry_state, queue_size
- States Processor: configured -> running -> disabled | failed
- States MetricSeries: accumulating -> exported -> reset
- `GEN-R01` The metrics-generator consumes ingested spans per tenant and derives metrics through configured processors.
- `GEN-R02` Supported processor types include service-graphs, span-metrics and local-blocks for different aggregation shapes.
- `GEN-R03` Each processor applies span filters so only matching spans contribute to its metrics.
- `GEN-R04` Cardinality is bounded per tenant by max_active_series, max_active_entities and max_cardinality_per_label.
- `GEN-R05` Derived metrics are remote-written to a Prometheus-compatible endpoint with configurable headers and retry.
- `GEN-R06` Collection runs on a configurable interval and can be disabled per tenant without affecting ingestion.
- `GEN-R07` Series exceeding cardinality limits are dropped and counted rather than silently exported.
- `GEN-R08` Native histogram output can be enabled with configurable bucket factor and reset duration.
- `GEN-R09` Span names can be sanitized before becoming label values to control cardinality.
- `GEN-R10` A per-tenant ingestion time-range slack controls how far back the generator accepts late spans.

**Stories:**
- `GEN-UC01` [P1] Tenant enables service-graphs processor and gets client/server metrics in Prometheus (GEN-R01, GEN-R02, GEN-R05)
  - Given service-graphs processor configured, when spans flow through, then aggregated service graph metrics are remote-written on each collection interval
  - Given no processor configured for a tenant, when spans arrive, then no derived metrics are produced for that tenant
- `GEN-UC02` [P2] High-cardinality tenant is protected by limits (GEN-R04, GEN-R07, GEN-R09)
  - Given max_active_series reached, when new series appear, then they are dropped and counted instead of exported
  - Given span-name sanitization enabled, when span names contain high-cardinality suffixes, then label values are normalized
- `GEN-UC03` [P3] Operator disables collection for one tenant during an incident (GEN-R06, GEN-R10)
  - Given disable_collection set for a tenant, when spans arrive, then the generator skips metric derivation for that tenant while ingestion continues

## tenancy (TEN) - Multi-tenant isolation via tenant header, per-tenant runtime overrides across ingestion, storage, query and generator.
- **Tenant**: tenant_id, active_traces, overrides
- **TenantOverrides**: ingestion, read, compaction, metrics_generator, search_attributes, source
- **FederatedQuery**: requesting_tenant, tenant_list
- States Tenant: active -> suspended | deleted
- States TenantOverrides: default -> overridden -> reverted | invalid
- `TEN-R01` Every API request carries tenant identity in the X-Scope-OrgID header; requests without it are rejected when multi-tenancy is enabled.
- `TEN-R02` Traces, blocks, index entries, caches and generator state are namespaced by tenant so tenants never read each other's data.
- `TEN-R03` Per-tenant overrides cover ingestion, read, compaction, metrics-generator and search-attribute settings and take precedence over defaults.
- `TEN-R04` Runtime override changes reload without restart; invalid documents are rejected while the last valid configuration stays active.
- `TEN-R05` tenant_shard_size controls how many block-builder partitions a tenant's traces spread across, enabling per-tenant write isolation.
- `TEN-R06` Search attributes can be scoped per tenant so attribute indexing differs between tenants on the same cluster.
- `TEN-R07` Metrics-generator processors and cardinality limits are configured per tenant.
- `TEN-R08` Usage metrics such as active traces and ingestion rate are tracked per tenant for capacity management.

**Stories:**
- `TEN-UC01` [P1] Two tenants push traces and query only their own data (TEN-R01, TEN-R02)
  - Given tenant A and tenant B ingesting traces, when A queries by ID or search, then only A's traces are returned
  - Given a request without a tenant header, when multi-tenancy is enabled, then it is rejected
- `TEN-UC02` [P1] Operator applies different retention and generator settings per tenant (TEN-R03, TEN-R04, TEN-R07)
  - Given tenant A retention of 7 days and tenant B of 30 days, when blocks age, then each tenant's blocks expire on its own schedule
  - Given an invalid override file, when it reloads, then the previous valid overrides remain active
- `TEN-UC03` [P2] Tenant gets dedicated search attributes without affecting others (TEN-R06, TEN-R02)
  - Given tenant A declares attribute order_id as a search attribute, when A queries on it, then matches resolve while tenant B's identical attribute stays unindexed

## Non-functional
- `NF01` Ingestion is rate-limited per tenant in bytes per second with a burst allowance, evaluated locally or globally per configuration.
- `NF02` Traces per tenant are capped by max_local_traces_per_user and max_global_traces_per_user limits.
- `NF03` Read queries are bounded by max search/metrics duration, max scanned bytes and an optional per-tenant query budget.
- `NF04` Metrics-generator cardinality is bounded by max_active_series, max_active_entities and max_cardinality_per_label.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream grafana/tempo at commit 71f9da169dac6e69926429ae2cc8013a1494aa01 on branch main (3.2.0-dev).
- `A02` Coverage targets the distributor/block-builder/storage/querier/generator path; backend-worker and experimental engines are out of scope.
- `A03` Tenant identity arrives via the X-Scope-OrgID header and is trusted input from the deployment, matching upstream behavior.

## Constraints
- **team**: na: upstream open-source project (grafana/tempo) maintained by Grafana Labs; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on main
- **budget_monthly**: na: no budget; self-hosted deployment with object storage chosen by the operator
- **infra_allowed**: ['kubernetes via helm charts', 'all-in-one binary', 'distributed microservices mode', 's3/gcs/azure/local object storage', 'kafka for distributor-to-block-builder transport', 'prometheus remote-write']
- **infra_forbidden**: ['proprietary hosted-only services', 'managed database required for operation']

## Technical plan
- **backend**: Go modules under modules/ (distributor, blockbuilder, querier, frontend, generator, storage, overrides) run as an all-in-one binary or separate processes
- **receivers**: embedded OpenTelemetry Collector receiver shim accepting OTLP gRPC/HTTP, Jaeger thrift/grpc and Zipkin (ING-R01)
- **storage**: object storage backends local filesystem, S3, GCS, Azure and S3 Express holding Parquet blocks plus a per-tenant block index (STB-R03, STB-R05, STB-R09)
- **wal**: local Parquet WAL on block-builder nodes for unflushed writeable blocks (STB-R01)
- **transport**: Kafka between distributor and block-builders in microservices mode; in-process handoff in monolithic mode (ING-R08)
- **query_engine**: TraceQL parser and parquet-based search executed by queriers, fanned out by the query-frontend (QRY-R02, QRY-R03, QRY-R06)
- **metrics_output**: metrics-generator remote-writes derived Prometheus metrics to a configured endpoint (GEN-R05)
- **deployment**: Helm charts under operations/helm and a single binary for all-in-one mode
- **tenancy**: X-Scope-OrgID header propagated to every module; runtime overrides via the overrides module (TEN-R01, TEN-R03)
- `D01` Traces are buffered in per-tenant writeable blocks with a local WAL before being sealed into Parquet complete blocks on object storage
  - because: high-volume ingestion needs durable buffering and columnar storage that queries can scan without listing objects (STB-R01, STB-R02, STB-R03)
  - rejected: writing each trace directly to object storage or a relational database
  - accepted_loss: recent traces are only searchable after block flush; live traces need a separate store
  - revisit_when: live-trace latency or block flush cost becomes user-visible
- `D02` The distributor hashes trace IDs onto block-builder partitions, using Kafka as the transport in distributed deployments
  - because: partitioning spreads write load and isolates tenants per constraints.infra_allowed, and the constraints allow self-hosted Kafka for the distributor-to-block-builder hop (ING-R08, TEN-R05)
  - rejected: a single shared write queue for all tenants
  - accepted_loss: an extra broker dependency in distributed mode; monolithic mode avoids it entirely
  - revisit_when: Kafka operational cost outweighs partition isolation benefits
- `D03` Search and metrics queries fan out from a query-frontend to queriers that read Parquet blocks located via the per-tenant index
  - because: read limits and query budgets (NF03) need a single place to split and bound work, and the tenant index avoids full backend listings (STB-R05, QRY-R06, QRY-R09)
  - rejected: querying object storage directly from every client
  - accepted_loss: two read paths: blocks for history and the live store for recent traces
  - revisit_when: live-store and block data diverge beyond acceptable lag
- `D04` Per-tenant configuration is delivered as runtime override documents reloaded without restart, validated before activation
  - because: ingestion, read, compaction and generator limits differ per tenant and must change without redeploys (TEN-R03, TEN-R04, NF01)
  - rejected: restarting the cluster or editing static config per tenant
  - accepted_loss: invalid override documents are rejected wholesale; partial application is not supported
  - revisit_when: operators need per-field partial overrides

## Data model
- **PushRequest**: tenant_id, traces, protocol
  - traces -> Trace (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **Trace**: trace_id, root_span, spans, tenant_id
  - spans -> Span (one-to-many)
  - tenant_id -> Tenant (many-to-one)
  - tenant_id -> WriteableBlock (many-to-one)
- **Span**: span_id, trace_id, name, start_time, end_time, attributes, status
  - trace_id -> Trace (many-to-one)
- **BlockBuilderRing**: partitions, replication_factor, healthy_count
  - partitions -> WriteableBlock (one-to-many)
- **IngestionLimiter**: rate_limit_bytes, burst_size_bytes, max_traces
  - tenant_id -> Tenant (many-to-one)
- **GeneratorInstance**: tenant_id, ring_member, active_series, active_entities
  - tenant_id -> Tenant (many-to-one)
  - tenant_id -> Processor (one-to-many)
- **Processor**: processor_type, config, span_filter
  - processor_type -> MetricSeries (one-to-many)
  - tenant_id -> GeneratorInstance (many-to-one)
- **MetricSeries**: name, labels, value, timestamp
- **RemoteWriteQueue**: endpoint, retry_state, queue_size
  - endpoint -> Processor (many-to-one)
- **TraceQLQuery**: expression, start, end, mode, limit
  - mode -> QueryFrontend (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **QueryFrontend**: shards, cache, query_budget
  - shards -> Querier (one-to-many)
  - id -> TraceQLQuery (one-to-many)
- **Querier**: block_fetchers, parquet_engine
  - block_fetchers -> CompleteBlock (many-to-one)
  - id -> LiveTraceStore (one-to-one)
- **LiveTraceStore**: recent_traces, tenant_scope
  - recent_traces -> Trace (one-to-many)
  - tenant_scope -> Tenant (many-to-one)
- **SearchAttributes**: name, type, scope
  - scope -> Tenant (many-to-one)
- **WriteableBlock**: tenant_id, trace_count, wal_position, encoding
  - tenant_id -> Tenant (many-to-one)
  - wal_position -> CompleteBlock (one-to-one)
  - tenant_id -> CompactionJob (many-to-many)
- **CompleteBlock**: block_id, tenant_id, start_time, end_time, size_bytes, parquet_objects, meta
  - tenant_id -> Tenant (many-to-one)
  - block_id -> BlockBackend (many-to-one)
  - block_ids -> CompactionJob (many-to-many)
- **BlockBackend**: backend_type, tenant_index, layout_version
  - tenant_index -> Tenant (one-to-many)
  - id -> CompleteBlock (one-to-many)
- **CompactionJob**: tenant_id, block_ids, window
  - block_ids -> CompleteBlock (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **RetentionPolicy**: tenant_id, block_retention, compaction_window
  - tenant_id -> Tenant (one-to-one)
  - tenant_id -> CompleteBlock (one-to-many)
- **Tenant**: tenant_id, active_traces, overrides
  - overrides -> TenantOverrides (one-to-one)
  - tenant_list -> FederatedQuery (one-to-many)
- **TenantOverrides**: ingestion, read, compaction, metrics_generator, search_attributes, source
  - tenant_id -> Tenant (many-to-one)
- **FederatedQuery**: requesting_tenant, tenant_list
  - tenant_list -> Tenant (many-to-many)

## Contracts
- Contract `trace_ingestion` [http] otel_collectors -> ingestion (ING-R01, ING-R02, ING-R04, ING-R05, ING-R08, ING-R09, ING-R10, TEN-R01)
  - idempotency: pushes are retried by collectors; distributor deduplicates by trace ID on re-shard (ING-R09)
- Contract `distributor_to_blockbuilder` [queue] ingestion -> storage (ING-R08, ING-R09, STB-R01)
  - idempotency: traces carry stable trace IDs and are re-sharded idempotently by hash (ING-R08)
  - on_failure: write failures surface as retryable errors to the producer and the WAL replays unflushed traces after restart (ING-R09, STB-R01)
- Contract `block_lifecycle` [job] storage -> object_storage (STB-R01, STB-R02, STB-R03, STB-R04, STB-R05)
  - idempotency: blocks are immutable once sealed; re-upload of the same block_id is a no-op (STB-R02, STB-R03)
  - on_failure: failed uploads keep the writeable block in WAL and retry on the next flush window (STB-R01, STB-R02)
- Contract `traceql_queries` [http] trace_consumers -> querying (QRY-R01, QRY-R02, QRY-R03, QRY-R06, QRY-R08, QRY-R10, TEN-R02)
  - idempotency: search and metrics queries are read-only and safe to retry; results are bounded by read limits (QRY-R02, QRY-R09)
- Contract `derived_metrics` [event] metrics-generator -> prometheus_remote_write (GEN-R01, GEN-R04, GEN-R05, GEN-R07)
  - idempotency: series carry name+labels+timestamp so remote-write retries are idempotent (GEN-R05)
  - on_failure: failed remote-writes stay in the retry queue with exponential backoff until the endpoint recovers (GEN-R05)
- Contract `tenant_overrides` [http] operators -> tenancy (TEN-R03, TEN-R04, TEN-R06, TEN-R07)
  - idempotency: override documents are validated atomically; identical reloads are no-ops (TEN-R04)

---
Gate status: OK
