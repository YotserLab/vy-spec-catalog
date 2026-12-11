# Spec (generated; do not edit)

**High-performance observability data pipeline daemon that ingests logs, metrics and traces from many sources, transforms them with VRL and routes them to many sinks with buffering and backpressure.**  (size L)

**Users:** operator: Engineer who writes the Vector configuration file and runs the daemon; telemetry_source: Upstream application or collector that pushes data to a Vector source endpoint; downstream_system: External service (cloud, database, SIEM, message broker) that receives data through a Vector sink

**Scope:** configuration loading and validation for sources, transforms, sinks and enrichment tables; environment variable interpolation, provider mode, component naming and graph edges; end-to-end acknowledgements propagation from sinks back to capable sources; file, http_server, socket, kafka, stdin, exec, prometheus scrape and internal_metrics sources; remap, filter, route, reduce, dedupe, throttle, aggregate, window and encoding conversion transforms; memory and disk buffers, batching, retry with Fibonacci backoff, concurrency, timeouts and rate limits; HTTP sinks with encoding, compression, TLS and health checks plus file, socket, console and blackhole sinks; internal metrics, component events gRPC API and graceful shutdown

**Out of scope:** VRL language grammar and standard library function semantics beyond remap usage; Provider-specific details of cloud sources and sinks (AWS/GCP/Azure SDK behavior, signing internals); Protocol internals of each sink beyond encoding, batching and retry contracts; Kubernetes/Docker orchestration manifests and deployment packaging; UI dashboard behavior; the API surface is the gRPC component introspection service

## configuration (CFG) - Configuration model for the pipeline: file formats, multi-file merge, environment interpolation, component identity, graph edges and acknowledgement propagation.
- **Component**: type, id, inputs, outputs, config
- **ConfigFile**: format, path, merged_sources, merged_transforms, merged_sinks
- States ConfigFile: raw -> interpolated -> validated -> built
- States Component: declared -> connected -> running -> shutdown
- `CFG-R01` Configuration is loaded from TOML, YAML, JSON or HCL files passed via --config or --config-dir; every file in a directory is loaded.
- `CFG-R02` Multiple configuration files are merged by component id; a component id is unique per type and a duplicate id is a configuration error.
- `CFG-R03` Environment variables are interpolated into string leaves as ${VAR} and ${VAR:-default}; referencing an unset variable without a default is a load error.
- `CFG-R04` Each component is declared under a section keyed by type and id, such as sources.file.logs, and the id may not contain a dot.
- `CFG-R05` A source must not declare inputs; a transform or sink must declare inputs referencing existing component ids or named outputs.
- `CFG-R06` Edges are defined by the inputs list of transforms and sinks; a transform or sink with no inputs receives no events.
- `CFG-R07` An event may carry finalizers; acknowledgements are enabled per source and sink, and a sink acknowledgement requires all upstream sources to support acknowledgement.
- `CFG-R08` When a sink or enrichment table has acknowledgements enabled, Vector enables sink acknowledgements on every capable source upstream through transforms and warns about sources that cannot acknowledge.
- `CFG-R09` A provider mode selects a preconfigured topology (for example the host_metrics or internal_metrics provider) and forbids declaring sources, transforms or sinks alongside it.
- `CFG-R10` Configuration is validated before the topology starts; any validation error aborts startup with all collected errors reported.
- `CFG-R11` Unknown configuration keys on a component are rejected at load time because component configs deny unknown fields.
- `CFG-R12` Global options such as data_dir, api.enabled, api.address and graceful shutdown limits apply to every component unless overridden.

**Stories:**
- `CFG-UC01` [P1] Operator defines a pipeline that ingests file logs and ships them to an HTTP endpoint (CFG-R01, CFG-R04, CFG-R05, CFG-R06)
  - Given a TOML config declaring sources.file.logs and sinks.http.out, when Vector starts, then the sink receives the file source events
  - Given a sink input naming a nonexistent component, when Vector loads config, then startup fails with a validation error
- `CFG-UC02` [P1] Operator interpolates secrets from the environment into sink credentials (CFG-R03)
  - Given ${API_TOKEN} unset, when config references ${API_TOKEN}, then startup fails with an interpolation error
  - Given ${API_TOKEN:-fallback} with the variable unset, when config loads, then the literal fallback value is used
- `CFG-UC03` [P2] Operator requests end-to-end acknowledgements from file inputs to a sink (CFG-R07, CFG-R08)
  - Given acknowledgements enabled on a sink, when the topology starts, then every capable upstream source has sink_acknowledgements enabled
  - Given an upstream source that cannot acknowledge, when propagation runs, then a warning about silent data loss is emitted

## sources (SRC) - Input adapters that produce events: file tailing with checkpoints, HTTP server ingestion, TCP/UDP sockets, Kafka consumer, stdin, exec, Prometheus scraping and internal self-metrics.
- **LogEvent**: timestamp, message, host, file
- **MetricEvent**: name, kind, value, tags
- **Checkpoint**: fingerprint, byte_offset, inode
- **ScrapeTarget**: url, interval, labels
- States Checkpoint: open -> rotated -> checkpointed
- States LogEvent: parsed -> enriched -> emitted
- `SRC-R01` The file source tails files matched by include globs minus exclude globs, applies exclude patterns after include, and tags each event with the full file path.
- `SRC-R02` A new file is read from the beginning by default; read_from can switch to end, and ignore_checkpoints forces checkpoint positions to be ignored while still writing new checkpoints.
- `SRC-R03` File checkpoints persist under data_dir keyed by a fingerprint computed from the first line(s) checksum or from device and inode, so rotation preserves continuity.
- `SRC-R04` ignore_older_secs skips files whose modification time is older than the threshold, protecting against accidentally tailing stale logs.
- `SRC-R05` Lines longer than max_line_bytes, defaulting to 100 KiB, are discarded rather than buffered unboundedly.
- `SRC-R06` Multiline aggregation joins continuation lines into one event and is opt-in via the multiline option with a timeout.
- `SRC-R07` The http_server source accepts JSON or logplex-encoded POSTs at a configurable path and answers with a configurable status code, defaulting to 200 OK.
- `SRC-R08` http_server can attach selected request headers and URL query parameters to each event, and supports basic or custom VRL authentication.
- `SRC-R09` Socket sources accept TCP, UDP and Unix datagram or stream connections and decode frames by a configurable method (newline, bytes, json, logplex, native gelf, etc.).
- `SRC-R10` The kafka source consumes messages from configured topics within a consumer group, supports compression and SASL/TLS authentication, and commits offsets per partition.
- `SRC-R11` The stdin source reads newline-delimited events from standard input; the exec source spawns a child process whose stdout lines become events and can restart it on exit.
- `SRC-R12` The prometheus_scrape source polls configured scrape targets on an interval, applies honor_labels and metric relabeling, and exposes target health.
- `SRC-R13` The internal_metrics source re-ingests Vector's own component metrics as events, and enable_api plus the gRPC API expose live component event and throughput streams.

**Stories:**
- `SRC-UC01` [P1] Operator tails application logs and survives restarts and rotation without data loss (SRC-R01, SRC-R02, SRC-R03, SRC-R04, SRC-R05)
  - Given a file source matching /var/log/app/*.log, when Vector restarts, then reading resumes at the persisted checkpoint offset
  - Given a rotated file matched by fingerprint, when the new file appears, then reading continues without re-emitting old lines
  - Given a line longer than 100 KiB, when it is read, then it is discarded
- `SRC-UC02` [P1] Operator receives log events pushed over HTTP from services (SRC-R07, SRC-R08)
  - Given POST /insert with a JSON array body, when the request arrives, then one event per element is emitted and the response code defaults to 200
  - Given headers allowlist configured, when a request arrives, then only the allowed headers are added to the event
- `SRC-UC03` [P2] Operator consumes events from Kafka topics (SRC-R10)
  - Given a kafka source on topic app-logs with group vector, when messages arrive, then events are decoded and offsets are committed after processing

## transforms (TRF) - Stateless and stateful event processors: VRL remap and filter conditions, route fan-out, reduce/dedupe/window aggregation, throttle, type conversion and cardinality limits.
- **Event**: timestamp, log, metric, trace
- **VrlProgram**: source, drop_on_error, drop_on_abort, reroute_dropped
- **Condition**: expression, type
- States Event: received -> unmatched -> dropped
- `TRF-R01` The remap transform executes a VRL program per event; the program can be inline source or loaded from one or more files.
- `TRF-R02` When a VRL program errors on an event and drop_on_error is false (default), the original unmodified event continues downstream.
- `TRF-R03` When drop_on_error is true, an event that errors is dropped; reroute_dropped additionally forwards the original event to a special output named dropped with drop annotations.
- `TRF-R04` When a VRL program aborts an event, drop_on_abort defaults to true and the aborted event is dropped unless reroute_dropped forwards it.
- `TRF-R05` The filter transform forwards only events matching its condition expression; non-matching events are dropped.
- `TRF-R06` The route transform emits each event to every route whose condition matches; events matching no route go to the reserved _unmatched output unless reroute_unmatched is false, which discards them.
- `TRF-R07` The reduce transform merges consecutive events of the same type into one event, with configurable merge strategy and expiration when no merge occurs.
- `TRF-R08` The dedupe transform caches events for a configurable period and drops any event identical to one already seen within the window.
- `TRF-R09` The throttle transform allows threshold events per key_field value per window_secs window and drops excess events; both values must be non-zero.
- `TRF-R10` log_to_metric, metric_to_log and trace_to_log convert between event kinds while preserving timestamps and relevant fields.
- `TRF-R11` The tag_cardinality_limit transform rewrites metric tag values exceeding a configured cardinality cap to a fixed placeholder value.
- `TRF-R12` The exclusive_route transform evaluates routes in order and sends each event to the first matching route only; non-matching events go to the reserved _unmatched output.

**Stories:**
- `TRF-UC01` [P1] Operator normalizes log fields with a VRL program (TRF-R01, TRF-R02, TRF-R03)
  - Given a remap program .foo = parse_json!(.message), when an event arrives, then the parsed fields are added to the event
  - Given a VRL runtime error and drop_on_error false, when processing fails, then the original event is forwarded unmodified
  - Given drop_on_error true and reroute_dropped true, when an event errors, then it is emitted to the dropped output with annotations
- `TRF-UC02` [P1] Operator splits traffic between sinks by condition (TRF-R05, TRF-R06)
  - Given a filter condition .level == "error", when an info event arrives, then it is dropped
  - Given a route with two matching conditions, when an event matches both, then it is emitted to both outputs
- `TRF-UC03` [P2] Operator bounds metric tag cardinality before export (TRF-R11)
  - Given a tag value count above the configured cap, when the transform runs, then excess values are rewritten to the placeholder

## topology (TOP) - Runtime pipeline mechanics: inter-component memory and disk buffers, when-full policies, sink batching, retry with Fibonacci backoff, request concurrency, graceful shutdown and the introspection API.
- **BufferStage**: type, max_size, max_events, when_full, data_dir
- **Batch**: max_events, max_bytes, timeout
- **RetryPolicy**: attempts, initial_backoff, max_duration, jitter
- States BufferStage: open -> full -> drained
- States Batch: collecting -> full_or_timeout -> flushed
- States RetryPolicy: attempt -> backoff -> retry | exhausted
- `TOP-R01` Each sink input is backed by a buffer stage that defaults to an in-memory buffer of 500 events with when_full block; memory buffers can also be bounded by max_size bytes.
- `TOP-R02` Disk buffers require a data_dir, persist events with 500ms sync granularity, and must declare max_size of at least 256 MiB.
- `TOP-R03` When a buffer is full the when_full policy applies: block (default) applies backpressure upstream, drop_newest discards the event, and overflow chains to the next buffer stage.
- `TOP-R04` A buffer topology can chain multiple stages (for example memory then disk); overflow is only valid when at least two stages are configured and the last stage must use block or drop_newest.
- `TOP-R05` Sink batching groups events until max_events, max_bytes or timeout_secs is reached; realtime sinks default to 1 second timeout and bulk sinks to 300 seconds.
- `TOP-R06` Batch max_bytes and max_events must be greater than zero, and each sink enforces its own allowed limits on these settings.
- `TOP-R07` Failed outbound requests retry with Fibonacci backoff starting at retry_initial_backoff_secs (default 1s), capped per-attempt at retry_max_duration_secs (default 30s), up to retry_attempts times (default unlimited).
- `TOP-R08` HTTP-based sinks default to a 60 second request timeout, unlimited retry attempts, adaptive concurrency, and full jitter on retry delays unless jitter_mode disables it.
- `TOP-R09` Rate limiting on outbound requests defaults to effectively unlimited requests per second; adaptive concurrency adjusts in-flight request counts based on observed latency.
- `TOP-R10` On SIGINT or SIGTERM Vector stops accepting new input and drains buffers for up to graceful_shutdown_limit_secs, defaulting to 60 seconds, then force-exits; a zero-equivalent no-limit mode waits indefinitely.
- `TOP-R11` A crashed or fatally errored component triggers a graceful shutdown of the whole topology rather than running degraded indefinitely.
- `TOP-R12` Setting api.enabled exposes a gRPC introspection API streaming per-component event counts and throughputs plus component health for tools like vector top.
- `TOP-R13` End-to-end acknowledgements only reach a source when every sink in its downstream paths supports acknowledgements; unsupported sinks degrade the guarantee silently by design of propagation.

**Stories:**
- `TOP-UC01` [P1] Operator survives a sink outage without losing buffered events (TOP-R02, TOP-R03, TOP-R07)
  - Given a disk buffer of 512 MiB on a sink input, when the sink is down, then events accumulate on disk and flush after recovery
  - Given a full memory buffer with when_full block, when the sink stalls, then upstream sources slow down instead of dropping events
- `TOP-UC02` [P1] Operator tunes batching and retry for a high-latency endpoint (TOP-R05, TOP-R07, TOP-R08)
  - Given a sink with max_bytes 10MB and timeout 5s, when events arrive slowly, then a batch flushes at the timeout even below max_bytes
  - Given a sink returning 503, when a request fails, then retries follow Fibonacci backoff with full jitter until success or attempt exhaustion
- `TOP-UC03` [P2] Operator observes live pipeline throughput (TOP-R12)
  - Given api.enabled true, when a client streams component metrics, then per-component received and sent event totals are returned

## sinks (SNK) - Output adapters that ship events downstream: HTTP-based sinks with encoding, compression, auth, TLS, health checks and retries, plus file, socket, console and blackhole sinks.
- **SinkRequest**: uri, method, headers, body, encoding, compression
- **EncodedEvent**: serializer, framer, transformer
- States SinkRequest: encoded -> batched -> sent -> acknowledged | retried | dropped
- `SNK-R01` HTTP-family sinks serialize each event with a serializer and frame the request body with a framer; newline-delimited JSON is a common default combination.
- `SNK-R02` Request bodies can be compressed with gzip, zstd, snappy or deflate and the matching Content-Encoding header is set automatically.
- `SNK-R03` HTTP sinks support configurable method, uri, headers and query parameters, plus basic, token, AWS SigV4 or custom VRL authentication.
- `SNK-R04` A sink may declare a healthcheck.uri that Vector probes before considering the sink healthy; the check runs the configured request against that endpoint.
- `SNK-R05` Outbound TLS is configurable per sink with optional CA certificates, client certificates and insecure skip-verify for development.
- `SNK-R06` The blackhole sink accepts and discards all events and exists mainly for testing topologies without a real destination.
- `SNK-R07` The file sink writes events to a local path, and the console and socket sinks write to stdout or a TCP/UDP/Unix socket respectively.
- `SNK-R08` A sink reports acknowledgement only after the downstream write succeeds; when acknowledgements are enabled upstream, sources receive the ack to checkpoint progress.
- `SNK-R09` Each sink type declares its own batch defaults: realtime sinks typically allow 1000 events or 10 MB with a 1 second timeout, while bulk sinks allow 10 MB with a 300 second timeout.
- `SNK-R10` Request-scoped data such as HTTP response bodies can be inspected for embedded errors via retry_strategy custom logic, which can retry otherwise successful responses.
- `SNK-R11` Events too large for the chosen encoding or sink limits are dropped with a logged error rather than blocking the whole batch indefinitely.

**Stories:**
- `SNK-UC01` [P1] Operator ships logs to an HTTPS endpoint with retries and compression (SNK-R01, SNK-R02, SNK-R03, SNK-R04)
  - Given an http sink with compression gzip and encoding json, when events are flushed, then the request body is gzip-compressed NDJSON
  - Given healthcheck.uri configured, when the endpoint is unreachable, then the sink reports unhealthy
- `SNK-UC02` [P1] Operator discards events for a dry-run topology (SNK-R06, SNK-R09)
  - Given a blackhole sink, when events arrive, then they are counted as sent and dropped
- `SNK-UC03` [P2] Operator writes events to a local file for archival (SNK-R07)
  - Given a file sink with path /var/spool/out.ndjson, when a batch flushes, then serialized events are appended to the file

## Non-functional
- `NF01` Memory buffers default to a maximum of 500 events per buffer and block upstream components when full; disk buffers must declare a minimum of 256 MiB of disk space.
- `NF02` Sink outbound requests default to a 60 second timeout, unlimited retries with Fibonacci backoff capped at 30 seconds between attempts, and adaptive concurrency.
- `NF03` File sources default to reading lines of at most 100 KiB and ignore files not modified within the last 600 seconds when ignore_older_secs is set.
- `NF04` Vector accepts TOML, YAML, JSON and HCL configuration files; multiple files may be supplied and are merged by component id.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream vectordotdev/vector at commit f037e5e59fd6855bba816e10a2f106c9a10f8c4f on branch master.
- `A02` Coverage is partial: the spec describes representative sources and sinks plus the shared contracts (config, buffers, retry) rather than every one of the 40+ sink types.
- `A03` VRL program semantics, enrichment table internals and per-component metric names are out of scope; only transform contracts are described.

## Constraints
- **team**: na: upstream is maintained by the Vector team (Datadog OSS lineage); the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: single-binary daemon; only infrastructure for endpoints it forwards to applies
- **infra_allowed**: ['single Rust binary or container running as a daemon', 'filesystem data_dir for file checkpoints and disk buffers (min 256 MiB declared)', 'outbound network to arbitrary sink endpoints (HTTP, TCP/UDP, cloud APIs, message brokers)', 'inbound listeners for file tail, http_server, socket and kafka-compatible sources', 'gRPC introspection API for vector top and component health']
- **infra_forbidden**: ['mandatory external database or control plane', 'Kubernetes operator or service mesh as a requirement', 'centralized multi-tenant management plane']

## Technical plan
- **language**: Rust
- **runtime**: single daemon process running an in-process component graph (sources -> transforms -> sinks)
- **config**: TOML, YAML, JSON or HCL files merged by component id; VRL for transform programs
- **buffering**: per-sink-input memory buffers by default (500 events, when_full block), optional disk stages under data_dir
- **api**: gRPC introspection API (component events, throughput, health) plus vector top CLI
- **resilience**: Fibonacci-backoff retries, adaptive concurrency, end-to-end acknowledgements
- `D01` Single-binary Rust daemon with an in-process topology instead of orchestrated microservices
  - because: Vector is a pipeline daemon; constraints forbid a mandatory control plane and the topology is defined by one config file (CFG-R01..R06)
  - rejected: Sidecar-per-pipeline or service-mesh deployment as the core model
  - accepted_loss: One process is a single failure domain for the whole pipeline
  - revisit_when: Deployments need pipeline sharding beyond one process's throughput
- `D02` VRL as the transform language instead of Lua or JavaScript
  - because: Remap/filter/route transforms (TRF-R01..R06) need memory-safe, fast-compiling per-event programs
  - rejected: Embedded Lua or QuickJS runtimes
  - accepted_loss: Smaller transform ecosystem; operators must learn VRL
  - revisit_when: VRL expressiveness gaps force workarounds in production configs
- `D03` Sink-side buffers with block backpressure as the default reliability model
  - because: NF01/NF02 and TOP-R01..R04 make lossless-by-default the contract; disk stages cover restart durability
  - rejected: Drop-on-full or unbounded in-memory queues
  - accepted_loss: Slow sinks backpressure the whole upstream path
  - revisit_when: Latency-sensitive pipelines prefer explicit drop policies per sink
- `D04` Kafka-compatible brokers supported as first-class source and sink components
  - because: constraints.infra_allowed lists message brokers as configured endpoints; SRC-R10 and sink contracts treat Kafka as a core integration, not an optional plugin
  - rejected: Requiring an external collector (e.g. Logstash) for broker ingestion
  - accepted_loss: Vector must track broker client semantics (offsets, consumer groups) itself
  - revisit_when: Broker protocol coverage is delegated to a dedicated connector project

## Data model
- **Component**: type: enum source|transform|sink, id: string unique per type, inputs: list component ids, outputs: list component ids, config: map
  - inputs -> Component (many-to-many)
- **ConfigFile**: format: enum toml|yaml|json|hcl, path: string, merged_sources: list, merged_transforms: list, merged_sinks: list
  - merged_sources -> Component (one-to-many)
  - merged_transforms -> Component (one-to-many)
  - merged_sinks -> Component (one-to-many)
- **LogEvent**: timestamp: timestamp, message: string, host: string, file: string path
- **MetricEvent**: name: string, kind: enum gauge|counter|..., value: number, tags: map
  - url -> ScrapeTarget (many-to-one)
- **Checkpoint**: fingerprint: string checksum|device+inode, byte_offset: integer, inode: integer
- **ScrapeTarget**: url: string, interval: duration, labels: map
  - url -> MetricEvent (one-to-many)
- **Event**: timestamp: timestamp, log: LogEvent optional, metric: MetricEvent optional, trace: map optional
  - log -> LogEvent (one-to-one)
  - metric -> MetricEvent (one-to-one)
- **VrlProgram**: source: string VRL code, drop_on_error: bool, drop_on_abort: bool, reroute_dropped: bool
  - event -> Event (many-to-one)
- **Condition**: expression: string VRL, type: enum filter|route
- **BufferStage**: type: enum memory|disk, max_size: bytes, max_events: integer, when_full: enum block|drop_newest|overflow, data_dir: path
  - buffer -> Batch (one-to-many)
- **Batch**: max_events: integer, max_bytes: bytes, timeout: duration secs
  - buffer -> BufferStage (many-to-one)
- **RetryPolicy**: attempts: integer unlimited default, initial_backoff: seconds, max_duration: seconds cap, jitter: bool
- **SinkRequest**: uri: string, method: enum, headers: map, body: bytes, encoding: serializer+framer, compression: enum
  - encoding -> EncodedEvent (one-to-one)
  - retry_strategy -> RetryPolicy (many-to-one)
- **EncodedEvent**: serializer: string, framer: string, transformer: string

## Contracts
- Contract `config_load` [job] operator_cli -> configuration (CFG-R01, CFG-R02, CFG-R03, CFG-R10, CFG-R11)
  - idempotency: config load is read-only validation; merged files are deterministic per component id (CFG-R02)
  - on_failure: any validation error aborts startup before the topology runs (CFG-R10)
- Contract `telemetry_pipeline` [event] sources -> transforms -> sinks (SRC-R01, TRF-R01, TRF-R02, SNK-R01, TOP-R01, TOP-R13)
  - idempotency: events are at-least-once; end-to-end acknowledgements let capable sources checkpoint only after sink success (TOP-R13, SNK-R08)
  - on_failure: buffer when_full policies govern backpressure or drops (TOP-R03); transform errors drop or reroute per TRF-R02..R04
- Contract `http_server_source` [http] log_shippers -> sources (SRC-R07, SRC-R08)
  - idempotency: POSTed events are independent; clients may retry without dedup guarantees beyond Vector's ack response (SRC-R07)
- Contract `kafka_source` [queue] kafka_brokers -> sources (SRC-R10)
  - idempotency: consumer-group offsets commit per partition after downstream acknowledgement (SRC-R10)
  - on_failure: uncommitted offsets are redelivered on restart; sink retries run per TOP-R07
- Contract `downstream_delivery` [queue] sinks -> downstream_systems (SNK-R01, SNK-R02, SNK-R03, SNK-R08, TOP-R05, TOP-R07, TOP-R08)
  - idempotency: sink requests are retried with Fibonacci backoff until success or process shutdown; acknowledgements propagate upstream (SNK-R08, TOP-R07)
  - on_failure: failed requests retry per TOP-R07/TOP-R08; oversized events are dropped with a logged error (SNK-R11)
- Contract `component_api` [http] operator_cli -> topology (TOP-R12, SRC-R13)
  - idempotency: read-only gRPC stream of component metrics and health (TOP-R12)

---
Gate status: OK
