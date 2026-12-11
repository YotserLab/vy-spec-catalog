# Spec (generated; do not edit)

**Distributed tracing backend that ingests spans in OTLP, Jaeger and Zipkin formats, stores them in pluggable backends and serves trace search, the Jaeger UI and sampling strategies.**  (size L)

**Users:** operator: Engineer who writes the Jaeger collector configuration and runs the binary; traced_service: Instrumented application that exports spans to a Jaeger receiver; end_user: Engineer or SRE who searches traces and views the dependency graph in the query UI; jaeger_agent: Legacy Jaeger agent or client that polls sampling strategies and reports spans; remote_backend: Another Jaeger deployment or remote storage endpoint acting as a backend

**Scope:** OpenTelemetry Collector Builder binary composition with Jaeger-specific components; receivers for OTLP gRPC/HTTP, Jaeger thrift/agent formats, Zipkin, Kafka and nop; processors for memory limiting, batching, filtering, attribute mutation, tail sampling and adaptive sampling; storage exporter writing sanitized spans to memory, badger, cassandra, elasticsearch, opensearch, clickhouse or grpc backends; trace store reader contract: GetTraces, FindTraces, FindTraceIDs, FindTraceSummaries, FindSpans, services and operations; query extension serving the v3 REST API, dependency graph, metrics, archive and the bundled UI; remote sampling extension serving file or adaptive sampling strategies over HTTP and gRPC; adaptive sampling processor aggregating root-span throughput into per-operation probabilities; multi-tenancy via a configurable header and allow-list, and optional authenticator extension for AI endpoints

**Out of scope:** Individual storage backend query languages and index mappings beyond the shared reader contract; Jaeger UI React application internals beyond the served assets and API contract; OTLP collector framework internals (component lifecycle, telemetry) beyond Jaeger configuration; Elasticsearch/ClickHouse index creation, rollover and cleaner tooling details; Jaeger v1 monolithic binary internals; this spec describes the v2 OCB architecture

## ingestion (ING) - Span intake: OTLP, Jaeger agent/thrift, Zipkin and Kafka receivers feeding the collector pipeline, plus the storage exporter that persists batches.
- **SpanBatch**: trace_id, span_id, service_name, operation, start_time, duration, tags
- **ReceiverEndpoint**: protocol, port, encoding
- **ExportQueue**: size, consumers, batch_min, flush_timeout
- States SpanBatch: received -> queued -> batched -> written | rejected
- States ExportQueue: open -> filling -> flushing -> blocked_on_overflow
- `ING-R01` The all-in-one binary runs OTLP receivers on gRPC 4317 and HTTP 4318 by default, Jaeger receivers on gRPC 14250, thrift_http 14268, thrift_binary 6832 and thrift_compact 6831, and Zipkin on 9411.
- `ING-R02` Running jaeger with no --config flag uses the embedded all-in-one configuration with an in-memory storage backend capped at 100000 traces.
- `ING-R03` The jaeger receiver accepts Jaeger thrift binary, compact and HTTP formats plus the Jaeger agent UDP protocol, converting spans into OTLP internally.
- `ING-R04` The kafka receiver consumes span records from configured topics with a configurable encoding (otlp_proto or jaeger formats) and initial offset.
- `ING-R05` The storage exporter resolves its named trace storage backend at startup and writes each batch synchronously through the storage writer contract.
- `ING-R06` Before writing, the storage exporter chains sanitizers: empty or missing service names become empty-service-name, empty span names become empty-span-name, invalid UTF-8 is replaced and negative durations are clamped to 1 nanosecond.
- `ING-R07` The exporter queue defaults to 8192 queued requests, one consumer, batch minimum 8192 items and 200ms flush timeout, and blocks producers on overflow rather than dropping.
- `ING-R08` When storage rejects spans terminally (RejectedSpansError), a dead-letter capable pipeline can re-route exactly those spans while the rest of the batch is acknowledged.
- `ING-R09` Receivers and exporters are wired declaratively in the collector YAML pipelines section; a traces pipeline lists receivers, processors and exporters.
- `ING-R10` nopreceiver and nopexporter exist for testing pipelines without real endpoints, and debugexporter prints received telemetry for local debugging.

**Stories:**
- `ING-UC01` [P1] Instrumented services export OTLP spans that land in storage (ING-R01, ING-R05, ING-R06, ING-R07)
  - Given an OTLP gRPC receiver on 4317 and storage exporter on memory backend, when spans arrive, then sanitized batches are written to the trace store
  - Given a span with empty service.name, when the exporter writes it, then the stored service name is empty-service-name
- `ING-UC02` [P1] Operator ingests historical or buffered spans from Kafka (ING-R04, ING-R09)
  - Given a kafka receiver on topic jaeger-spans with otlp_proto encoding, when records arrive, then spans enter the traces pipeline and offsets advance
- `ING-UC03` [P2] Operator runs a smoke-test pipeline without real endpoints (ING-R10)
  - Given nop receiver and nop exporter wired in a pipeline, when spans are generated, then they are accepted and discarded without error

## processing (PRC) - Collector processors that shape the span stream: memory limiting, batching, filtering, attribute mutation, tail sampling policies and queue-based batching.
- **ProcessorConfig**: type, settings
- **Span**: trace_id, span_id, attributes, sampling_decision
- **TailSamplingPolicy**: type, rate, latency, key
- States Span: received -> limited -> filtered -> batched -> sampled -> exported
- States TailSamplingPolicy: declared -> compiled -> evaluated_per_trace
- `PRC-R01` The memory_limiter processor sheds load when memory usage exceeds configured limits, protecting the collector from OOM during bursts.
- `PRC-R02` The batch processor groups spans until min_size, max_size or flush_timeout is reached, reducing per-request overhead before export.
- `PRC-R03` The queue_batch processor combines queueing with batching so bursts are absorbed before being sent downstream.
- `PRC-R04` The filter processor drops spans or whole trace batches whose attributes fail configured OTTL or expression conditions.
- `PRC-R05` The attributes processor mutates span or resource attributes: inserting, updating, deleting, hashing or converting values by configured rules.
- `PRC-R06` Tail sampling evaluates policies per trace once all spans of the trace arrive or a decision timeout expires, keeping or dropping the whole trace consistently.
- `PRC-R07` Tail sampling policies include probabilistic, latency, attribute-based, rate-limiting, span-count and Jaeger-specific always-sample rules configured per processor.
- `PRC-R08` A tail-sampled trace keeps its sampling decision consistent across all spans, including spans arriving after the decision via the trace-scoped decision store.
- `PRC-R09` Processors execute in the order declared in the pipeline; a rejected or filtered span never reaches later processors.
- `PRC-R10` The connector-based pipeline allows a connector to fork spans into both a trace consumer and a metrics consumer without duplicating receivers.

**Stories:**
- `PRC-UC01` [P1] Operator bounds memory and batches spans before storage writes (PRC-R01, PRC-R02, PRC-R03, PRC-R09)
  - Given memory_limiter at 80 percent, when usage crosses the limit, then incoming spans are rejected before reaching the exporter
  - Given batch min_size 100 and flush_timeout 5s, when 40 spans arrive, then they flush at the timeout
- `PRC-UC02` [P1] Operator samples traces by tail policies to keep interesting traces whole (PRC-R06, PRC-R07, PRC-R08)
  - Given a probabilistic policy at 10 percent, when a trace completes, then either all its spans are kept or all dropped
  - Given a latency policy at 2s, when any span exceeds 2s, then the whole trace is kept
- `PRC-UC03` [P2] Operator drops noisy health-check spans at ingestion (PRC-R04, PRC-R05)
  - Given a filter on span name healthcheck, when matching spans arrive, then they are excluded from export
  - Given an attributes insert rule, when a span arrives, then the configured attribute is added before export

## storage (STR) - Trace persistence: pluggable storage backends behind a shared reader/writer contract, span sanitization, memory ring buffer, badger embedded store, remote grpc backend and search capabilities.
- **TraceStore**: backend_type, traces, dependencies
- **Trace**: trace_id, spans, start_time, duration, service_names
- **DependencyLink**: parent, child, call_count
- States Trace: written -> indexed -> searchable -> archived
- States TraceStore: configured -> started -> serving | degraded
- `STR-R01` Trace backends are named under jaeger_storage backends and support memory, badger, cassandra, elasticsearch, opensearch, clickhouse and grpc remote storage.
- `STR-R02` WriteTraces is contractually synchronous: it returns nil only after the batch is durably persisted; Elasticsearch/OpenSearch writing is asynchronous by default as an explicit RFC deviation.
- `STR-R03` Memory storage stores traces in a ring buffer bounded by max_traces, which must be greater than zero and applies per tenant when tenancy is enabled.
- `STR-R04` GetTraces returns single-use iterators of ptrace.Traces chunks that never mix spans from multiple traces; large traces may split across consecutive chunks.
- `STR-R05` FindTraces, FindTraceIDs and FindTraceSummaries share the same query parameters; summaries fall back to client-side aggregation when the backend cannot compute them natively.
- `STR-R06` FindSpans returns pages of individual spans matching a query and may be unsupported by a backend, which reports ErrUnsupported.
- `STR-R07` Search depth is capped at MaxSearchDepth 10000 and results are paginated with opaque page tokens.
- `STR-R08` Backends that reject spans with terminal errors return RejectedSpansError identifying each rejected span so callers can re-route poison pills while retrying transient failures.
- `STR-R09` GetServices and GetOperations only return names observed within the backend's retention period.
- `STR-R10` Badger provides an embedded LSM key-value backend requiring no external service, suitable for single-node deployments.
- `STR-R11` The grpc backend forwards storage operations to a remote Jaeger remote-storage endpoint, enabling centralized storage for agents and queries.
- `STR-R12` Dependency links between services are stored separately from spans and served by the dependency reader for the service map.

**Stories:**
- `STR-UC01` [P1] Operator stores spans in the embedded memory backend for all-in-one use (STR-R01, STR-R03, ING-R05)
  - Given memory backend with max_traces 100000, when more than 100000 traces are written, then the oldest traces are evicted from the ring buffer
- `STR-UC02` [P1] Query service retrieves traces by ID and by search parameters (STR-R04, STR-R05, STR-R07)
  - Given two stored traces, when GetTraces is called with both IDs, then chunks are returned grouped per trace without mixing
  - Given a query with limit, when more results exist, then a next page token is returned
- `STR-UC03` [P2] Operator inspects the service dependency graph (STR-R12)
  - Given stored spans with parent-child service references, when dependencies are queried, then deduplicated service links with call counts are returned

## query (QRY) - Trace query service: v3 REST endpoints for traces, spans, summaries, services, operations and capabilities, dependency graph, span metrics, archive and the bundled UI.
- **TraceQuery**: service, operation, tags, min_duration, max_duration, start_time, end_time, limit
- **TraceSummary**: trace_id, root_service, start_time, span_count, errors
- States TraceQuery: parsed -> validated -> executed -> paginated
- `QRY-R01` The query extension serves REST endpoints under /api/v3: traces, traces/{traceID}, trace-summaries, spans, services, operations and capabilities.
- `QRY-R02` GET /api/v3/services lists service names and GET /api/v3/operations lists operation names for a given service within retention.
- `QRY-R03` Trace search accepts service, operation, tag, duration and time-range filters plus limit and pagination; queries without a service name require backend capability support.
- `QRY-R04` Trace results are paginated with opaque page tokens and each page may span multiple transport chunks without mixing traces.
- `QRY-R05` GET /api/v3/trace-summaries returns lightweight per-trace metadata for result lists, computed natively by capable backends or aggregated client-side.
- `QRY-R06` GET /api/v3/capabilities reports which search features the configured storage backend supports, such as search without service name.
- `QRY-R07` Dependency endpoints serve the service dependency graph deduplicated and optionally filtered by service and time window.
- `QRY-R08` Metrics endpoints serve aggregated latency, call count, error count and dimension breakdowns when a metrics-capable storage backend is configured.
- `QRY-R09` The query extension can be configured with an archive storage backend so POST archive moves a trace out of the primary store.
- `QRY-R10` Query interceptors are extensions that can rewrite or reject trace results on the read path, resolved at startup.
- `QRY-R11` The bundled UI is served by the same query endpoint, backed by a UI configuration file controlling feature visibility.
- `QRY-R12` Clock skew adjustment and max trace size are configurable query-service options; max trace size of 0 means unlimited.

**Stories:**
- `QRY-UC01` [P1] Engineer searches traces by service and inspects one trace (QRY-R01, QRY-R02, QRY-R03, QRY-R04)
  - Given stored traces for service frontend, when GET /api/v3/traces?service=frontend is called, then matching traces are returned with a page token if more exist
  - Given trace ID abc, when GET /api/v3/traces/abc is called, then the full trace with all spans is returned
- `QRY-UC02` [P1] Engineer views the service map and latency metrics (QRY-R07, QRY-R08)
  - Given dependency data, when /api/dependencies is called, then deduplicated service links with call counts are returned
  - Given a metrics backend, when /api/metrics/latencies is called, then latency aggregates per operation are returned
- `QRY-UC03` [P2] Engineer archives an old trace to cold storage (QRY-R09)
  - Given archive storage configured, when POST /api/archive/{traceID} is called, then the trace is moved to the archive backend

## sampling (SMP) - Sampling strategy distribution: remote sampling extension serving file or adaptive strategies over HTTP and gRPC, and the adaptive sampling processor computing per-operation probabilities.
- **SamplingStrategy**: service, operation, type, probability, rate
- **SamplingConfig**: strategy_type, default_probability, reload_interval
- **OperationStats**: service, operation, qps, traces_seen
- States SamplingStrategy: loaded -> served -> reloaded
- States OperationStats: observed -> aggregated -> probability_computed -> published
- `SMP-R01` The remote_sampling extension serves sampling strategies over HTTP on port 5778 and gRPC on 5779 by default in the all-in-one config.
- `SMP-R02` File-based sampling loads strategies from a JSON file with a configurable default sampling probability and reload interval, defaulting to probability 1 in all-in-one.
- `SMP-R03` Adaptive sampling computes a probability per service-operation from observed root-span throughput targeting a configurable samples-per-second rate per operation.
- `SMP-R04` Adaptive sampling defaults: target_samples_per_second 1, calculation_interval 1 minute, initial_sampling_probability 0.001 and min_sampling_probability 0.00001.
- `SMP-R05` New operations start at the initial probability; when observed QPS is zero the probability doubles each cycle to force discovery of new traffic.
- `SMP-R06` Calculated probabilities are clamped to the range [min_sampling_probability, 1.0] and published to the sampling store for agents to poll.
- `SMP-R07` The adaptive sampling processor passes every span in the trace pipeline to the aggregator, which only counts root spans when computing throughput.
- `SMP-R08` A distributed lock elects a single aggregator writer in multi-node deployments so probabilities are computed once per cluster.
- `SMP-R09` Agents poll the remote sampling endpoints and cache strategies locally, so strategy updates propagate on the next poll interval.
- `SMP-R10` The remote sampling extension can serve strategies backed by the file provider or the adaptive provider configured under remotesampling.

**Stories:**
- `SMP-UC01` [P1] Operator serves static sampling probabilities to agents (SMP-R01, SMP-R02, SMP-R09)
  - Given a strategies file marking service A at 0.5, when an agent polls the HTTP endpoint, then it receives the 0.5 probability for that service
  - Given the file changes on disk, when reload_interval elapses, then new strategies are served
- `SMP-UC02` [P1] Operator lets the system adapt sampling to target trace volume (SMP-R03, SMP-R04, SMP-R05, SMP-R06, SMP-R07)
  - Given target 1 sample per second and an operation at 1000 qps, when a calculation cycle runs, then the published probability is near 0.001
  - Given a brand-new operation, when the first spans arrive, then sampling starts at the initial probability 0.001
- `SMP-UC03` [P2] Operator runs adaptive sampling on multiple collector nodes (SMP-R08)
  - Given two nodes sharing a sampling store, when both start aggregators, then the distributed lock lets only one compute and publish probabilities

## access (ACT) - Access control surface: optional tenancy isolation via a configurable header and tenant allow-list, and an optional authenticator extension guarding AI assistant endpoints.
- **Tenant**: id, header_value
- **Authenticator**: extension_id, request_params
- States Tenant: declared -> allowed | rejected
- States Authenticator: configured -> bound -> admitting | rejecting
- `ACT-R01` Multi-tenancy is disabled by default; when enabled, requests must carry a non-empty tenant value in the configured header, defaulting to x-tenant.
- `ACT-R02` When a tenants allow-list is configured, only listed tenant values are accepted; an empty tenant is never valid even without an allow-list.
- `ACT-R03` Tenant context propagates through storage so each tenant sees only its own traces; memory storage applies max_traces per tenant.
- `ACT-R04` The optional ai.auth configuration binds an authenticator extension (for example basic auth) to the AI assistant endpoints, rejecting unauthenticated requests with 401.
- `ACT-R05` Query interceptor extensions can reject or rewrite trace results on the read path in addition to transport-level authentication.
- `ACT-R06` Health check, pprof, expvar and zpages extensions expose operational endpoints that are unauthenticated by default and meant for cluster-internal access.
- `ACT-R07` Remote storage and query services forward the tenant header so a centralized backend enforces the same isolation.

**Stories:**
- `ACT-UC01` [P1] Operator isolates traces per customer tenant (ACT-R01, ACT-R02, ACT-R03)
  - Given tenancy enabled with header x-tenant, when a request carries x-tenant: acme, then only acme traces are returned
  - Given a request without the tenant header, when tenancy is enabled, then the request is rejected
- `ACT-UC02` [P2] Operator protects the AI assistant endpoints (ACT-R04)
  - Given ai.auth bound to a basic auth extension, when a request lacks credentials, then it receives 401 before reaching the AI handler

## Non-functional
- `NF01` Memory storage keeps at most max_traces spans in a ring buffer, defaulting to 100000 in the all-in-one config, applied per tenant when tenancy is enabled.
- `NF02` The storage exporter queue defaults to 8192 requests with one consumer, batch min size 8192 items and 200ms flush timeout, blocking on overflow.
- `NF03` Search results are paginated and bounded; FindTraceSummaries falls back to client-side aggregation when the backend cannot compute summaries natively.
- `NF04` Adaptive sampling defaults target 1 sample per second per operation with an initial probability of 0.001, minimum 0.00001 and a 1 minute calculation interval.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream jaegertracing/jaeger at commit 5b725628182490ed8e6a8243ebcfa65cba9c512c on branch main (Jaeger v2 OCB architecture).
- `A02` Coverage is partial: storage backend internals, the Jaeger UI bundle and per-receiver protocol details are summarized through shared contracts.
- `A03` Jaeger v1 storage v1 API compatibility is exposed through the v1adapter; legacy query API endpoints are treated as derived from the v2 query service.

## Constraints
- **team**: CNCF Jaeger community maintainers (jaegertracing organization)
- **deadline**: na: continuous upstream development, no release deadline
- **budget_monthly**: na: open-source CNCF project, no budget data
- **infra_allowed**: ['go', 'grpc', 'http', 'otlp', 'kafka', 'cassandra', 'elasticsearch', 'opensearch', 'clickhouse', 'badger', 'docker']
- **infra_forbidden**: ['mysql', 'postgresql']

## Technical plan
- **language**: Go
- **framework**: OpenTelemetry Collector components composed via the Collector Builder (OCB)
- **protocols**: OTLP gRPC/HTTP, Jaeger thrift/agent, Zipkin, gRPC remote storage, HTTP query and sampling APIs
- **storage**: Pluggable trace backends: memory ring buffer, badger embedded LSM, cassandra, elasticsearch, opensearch, clickhouse, grpc remote
- **frontend**: Bundled Jaeger UI (React SPA) served by the query extension
- **deployment**: Single all-in-one binary by default; receivers, processors and exporters wired declaratively in collector YAML
- `D01` Make WriteTraces synchronous: return nil only after the batch is durably persisted
  - because: Spans acknowledged to receivers must not be silently lost; elasticsearch/opensearch async writing is an explicit RFC deviation (STR-R02, ING-R05)
  - rejected: Fire-and-forget writes that ack before persistence
  - accepted_loss: Write latency is added to the export path; backpressure must be absorbed by the queue (NF02)
  - revisit_when: Storage backends offer durable async semantics that preserve the contract
- `D02` Compose the binary from collector components with Jaeger-specific receivers, processors and extensions instead of a monolith
  - because: OCB lets operators include only needed components and share the collector pipeline model (ING-R09, ING-R10)
  - rejected: A single hand-written ingestion/storage/query binary
  - accepted_loss: Operators must understand collector YAML pipelines to customize
  - revisit_when: Component composition becomes a support burden for typical deployments
- `D03` Bound the storage exporter queue at 8192 requests and block producers on overflow rather than dropping
  - because: Burst traffic must not silently lose spans; backpressure propagates to receivers (ING-R07, NF02)
  - rejected: Unbounded queues or drop-on-overflow policies
  - accepted_loss: Producers stall under sustained storage outages instead of shedding load
  - revisit_when: Sustained storage outages show queue-blocking harms availability more than data loss
- `D04` Keep all storage backends behind one reader/writer contract (GetTraces, FindTraces, FindTraceIDs, FindTraceSummaries, FindSpans)
  - because: Query, sampling and UI code stay backend-agnostic; capabilities are reported instead of assumed (STR-R04..STR-R09, QRY-R06)
  - rejected: Per-backend query implementations exposed to callers
  - accepted_loss: Some backends cannot compute summaries or span search natively and fall back to client-side work (NF03)
  - revisit_when: A new backend cannot satisfy the contract without unacceptable cost
- `D05` Propagate tenant identity through a configurable header with an optional allow-list, enforced inside storage
  - because: Multi-tenant deployments need isolation on both write and read paths without per-backend auth code (ACT-R01..ACT-R03, ACT-R07)
  - rejected: API-key auth on every endpoint or per-backend tenant tables
  - accepted_loss: Tenancy is header-trust based; deployments must protect the header at the edge
  - revisit_when: A deployment needs cryptographic tenant authentication

## Data model
- **SpanBatch**: trace_id: string, span_id: string, service_name: string, operation: string, start_time: timestamp, duration: duration, tags: map
  - trace_id -> Trace (many-to-one)
- **ReceiverEndpoint**: protocol: enum otlp|jaeger|zipkin, port: int, encoding: enum
- **ExportQueue**: size: int default 8192, consumers: int default 1, batch_min: int default 8192, flush_timeout: duration default 200ms
  - backend -> TraceStore (many-to-one)
- **ProcessorConfig**: type: string, settings: map
- **Span**: trace_id: string, span_id: string, attributes: map, sampling_decision: enum
  - trace_id -> Trace (many-to-one)
- **TailSamplingPolicy**: type: enum probabilistic|latency|attribute|rate, rate: float, latency: duration, key: string
- **TraceQuery**: service: string, operation: string, tags: map, min_duration: duration, max_duration: duration, start_time: timestamp, end_time: timestamp, limit: int
- **TraceSummary**: trace_id: string, root_service: string, start_time: timestamp, span_count: int, errors: int
  - trace_id -> Trace (many-to-one)
- **SamplingStrategy**: service: string, operation: string, type: enum, probability: float, rate: float
- **SamplingConfig**: strategy_type: enum file|adaptive, default_probability: float, reload_interval: duration
- **OperationStats**: service: string, operation: string, qps: float, traces_seen: int
- **TraceStore**: backend_type: enum memory|badger|cassandra|elasticsearch|opensearch|clickhouse|grpc, traces: collection, dependencies: collection
  - traces -> Trace (one-to-many)
- **Trace**: trace_id: string, spans: collection, start_time: timestamp, duration: duration, service_names: list
  - trace_id -> Span (one-to-many)
  - backend_type -> TraceStore (many-to-one)
- **DependencyLink**: parent: service name, child: service name, call_count: int
- **Tenant**: id: string, header_value: string
- **Authenticator**: extension_id: string, request_params: map

## Contracts
- Contract `otlp_ingestion` [http] ['instrumented services'] -> ingestion (O, T, L, P, ,,  , J, a, e, g, e, r,  , a, n, d,  , Z, i, p, k, i, n,  , r, e, c, e, i, v, e, r, s,  , c, o, n, v, e, r, t,  , s, p, a, n, s,  , i, n, t, o,  , t, h, e,  , c, o, l, l, e, c, t, o, r,  , p, i, p, e, l, i, n, e,  , -, >,  , I, N, G, -, R, 0, 1, ,,  , I, N, G, -, R, 0, 3, ,,  , I, N, G, -, R, 0, 9)
  - idempotency: na: receivers accept span batches without deduplication; retries may duplicate spans
- Contract `span_pipeline` [event] ['ingestion'] -> processing -> storage (P, r, o, c, e, s, s, o, r, s,  , e, x, e, c, u, t, e,  , i, n,  , d, e, c, l, a, r, e, d,  , o, r, d, e, r, ;,  , f, i, l, t, e, r, e, d,  , s, p, a, n, s,  , n, e, v, e, r,  , r, e, a, c, h,  , l, a, t, e, r,  , s, t, a, g, e, s,  , -, >,  , P, R, C, -, R, 0, 9, ,,  , I, N, G, -, R, 0, 8)
  - idempotency: na: each span flows the pipeline once; filtering and sampling decide keep/drop per PRC-R09
  - on_failure: Rejected or terminally failed spans are re-routable via dead-letter while the rest of the batch is acknowledged (ING-R08, STR-R08)
- Contract `storage_write_queue` [queue] ['ingestion'] -> storage (E, x, p, o, r, t, e, r,  , s, a, n, i, t, i, z, e, s,  , s, p, a, n, s,  , a, n, d,  , w, r, i, t, e, s,  , b, a, t, c, h, e, s,  , t, h, r, o, u, g, h,  , t, h, e,  , b, o, u, n, d, e, d,  , q, u, e, u, e,  , -, >,  , I, N, G, -, R, 0, 6, ,,  , I, N, G, -, R, 0, 7, ,,  , S, T, R, -, R, 0, 2)
  - idempotency: WriteTraces is synchronous per batch; a retried write may duplicate spans in non-idempotent backends (STR-R02)
  - on_failure: Terminally rejected spans return RejectedSpansError identifying each span for re-routing; transient failures retry the batch (STR-R08, ING-R08)
- Contract `trace_query_api` [http] ['query'] -> trace search clients (v, 3,  , R, E, S, T,  , A, P, I,  , s, e, r, v, e, s,  , t, r, a, c, e, s, ,,  , s, u, m, m, a, r, i, e, s, ,,  , s, e, r, v, i, c, e, s, ,,  , o, p, e, r, a, t, i, o, n, s, ,,  , d, e, p, e, n, d, e, n, c, i, e, s,  , a, n, d,  , a, r, c, h, i, v, e,  , -, >,  , Q, R, Y, -, R, 0, 1, ., ., Q, R, Y, -, R, 0, 9)
  - idempotency: na: read-only endpoints; pagination uses opaque page tokens (QRY-R04, STR-R07)
- Contract `sampling_strategy_service` [http] ['sampling'] -> jaeger agents (R, e, m, o, t, e,  , s, a, m, p, l, i, n, g,  , s, e, r, v, e, s,  , f, i, l, e,  , o, r,  , a, d, a, p, t, i, v, e,  , s, t, r, a, t, e, g, i, e, s,  , o, v, e, r,  , H, T, T, P,  , a, n, d,  , g, R, P, C,  , -, >,  , S, M, P, -, R, 0, 1, ,,  , S, M, P, -, R, 0, 2, ,,  , S, M, P, -, R, 1, 0)
  - idempotency: na: agents poll strategies and cache locally; stale reads are tolerated (SMP-R09)
- Contract `remote_storage_grpc` [http] ['storage'] -> remote storage endpoints (G, r, p, c,  , b, a, c, k, e, n, d,  , f, o, r, w, a, r, d, s,  , s, t, o, r, a, g, e,  , o, p, e, r, a, t, i, o, n, s,  , t, o,  , a,  , c, e, n, t, r, a, l, i, z, e, d,  , r, e, m, o, t, e,  , e, n, d, p, o, i, n, t,  , -, >,  , S, T, R, -, R, 1, 1, ,,  , A, C, T, -, R, 0, 7)
  - idempotency: na: storage operations are forwarded as calls; retries follow the remote backend contract (STR-R11)

---
Gate status: OK
