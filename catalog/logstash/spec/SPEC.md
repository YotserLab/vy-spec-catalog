# Spec (generated; do not edit)

**Server-side data processing pipeline that ingests events from input plugins, transforms them through filter plugins and delivers batches to output plugins with memory or persisted queueing.**  (size L)

**Users:** operator: Engineer or platform team that writes logstash.yml, pipelines.yml and .conf pipeline files and runs the Logstash agent; downstream_system: External service (Elasticsearch, Kafka, files, APIs) that receives processed event batches; plugin_author: Developer who writes Logstash plugins against the plugin API and DSL; api_client: Operator tooling or monitoring system calling the Logstash REST API for stats and pipeline control

**Scope:** pipeline lifecycle and worker/batch execution model with ordered and unsafe shutdown modes; plugin type system (input, filter, output, codec), config DSL validation, concurrency modes and delegator metrics; event data model with reserved @timestamp and tags fields, cancellation and parse-failure tagging; filter semantics for grok, mutate, date, drop, clone and conditional routing; output delivery contract, retry behavior and dead-letter queue; memory versus persisted queue with pages, checkpoints, capacity limits, drain and crash recovery; logstash.yml settings, pipelines.yml multi-pipeline definitions, config sources, hot reload and REST API

**Out of scope:** individual plugin implementations (beats inputs, elasticsearch output, specific filters) which live in separate repositories; x-pack commercial features licensed under the Elastic License; JVM tuning internals, JRuby bootstrap and Gradle build mechanics; Kibana and Elastic Stack integrations outside the Logstash agent; Central pipeline management server-side implementation details

## pipeline (PL) - Pipeline lifecycle, worker/batch execution model, ordered processing and graceful shutdown ordering for Logstash pipelines.
- **Pipeline**: id, workers, batch size, batch delay, queue type, ordered
- States Pipeline: created -> starting -> running -> stopping -> stopped | crashed
- `PL-R01` Each pipeline has a unique pipeline.id; the default single pipeline is named main.
- `PL-R02` Pipeline startup registers outputs and filters first, then starts worker threads, and starts input plugins last.
- `PL-R03` Shutdown reverses startup order: inputs stop first, workers drain in-flight batches, then filters and outputs close.
- `PL-R04` pipeline.workers controls how many threads execute the filter-plus-output stage; it defaults to the number of available CPU cores.
- `PL-R05` Events are grouped into batches of up to pipeline.batch.size, or flushed early after pipeline.batch.delay milliseconds of waiting for more input.
- `PL-R06` When a batch grows beyond the configured chunking factor during filtering, it is split into smaller chunks based on pipeline.batch.size before reaching outputs.
- `PL-R07` With pipeline.ordered enabled, each worker processes batches in arrival order; with it disabled, workers may process batches concurrently out of order.
- `PL-R08` With pipeline.unsafe_shutdown enabled, shutdown does not wait for in-flight batches to finish, risking data loss for speed.
- `PL-R09` A pipeline that crashes is marked crashed and its metrics reflect the failure instead of silently continuing.
- `PL-R10` Worker threads report stalling when a batch takes longer than expected, surfacing slow filters or outputs via metrics.

**Stories:**
- `PL-UC01` [P1] Operator starts Logstash with a single main pipeline and events flow input to output (PL-R01, PL-R02, PL-R04, PL-R05)
  - Given a valid config string, when the agent starts, then outputs and filters register before workers and inputs start
  - Given pipeline.workers 2 and batch.size 100, when 250 events arrive, then they are processed in batches across two worker threads
- `PL-UC02` [P1] Operator stops the pipeline and pending events drain before exit (PL-R03, PL-R08)
  - Given a running pipeline with in-flight batches, when shutdown is requested, then inputs stop accepting events and workers finish current batches before outputs close
  - Given pipeline.unsafe_shutdown true, when shutdown is requested, then workers do not wait for batch completion

## plugins (PLG) - Plugin type system covering inputs, filters, outputs and codecs, the config DSL validation, concurrency modes and metrics instrumentation.
- **Plugin**: type, name, params, id
- States Plugin: declared -> validated -> registered -> running -> closed | failed
- `PLG-R01` Plugins are declared in config blocks of type input, filter, output or codec and resolved through the plugin registry by name.
- `PLG-R02` Every plugin declares its parameters through the config DSL; undeclared parameters are rejected and declared ones are type-checked and coerced at instantiation.
- `PLG-R03` An input plugin implements register for setup and run for its collection loop; a filter implements filter or multi_filter; an output implements register and receive or multi_receive; a codec implements decode and encode.
- `PLG-R04` Plugins declaring concurrency shared allow multiple worker threads to call them simultaneously; concurrency single serializes calls through one thread.
- `PLG-R05` Every plugin runs behind a delegator that adds metrics collection and thread-safety wrapping around the plugin instance.
- `PLG-R06` Plugins accept a common enable_metric flag defaulting to true and an optional id used for metric namespacing and log correlation.
- `PLG-R07` A plugin whose register raises an error prevents its pipeline from starting with a descriptive error.
- `PLG-R08` Deprecated config parameters still work but emit a deprecation warning naming the parameter and its replacement guidance.
- `PLG-R09` Config values support environment variable interpolation and escape styles controlled by config.field_reference.escape_style.
- `PLG-R10` Codec plugins are referenced from inputs and outputs through a codec parameter and transform serialized payloads into or out of events.

**Stories:**
- `PLG-UC01` [P1] Operator declares a plugin with typed params and invalid params are rejected at startup (PLG-R01, PLG-R02, PLG-R07)
  - Given an output block with an unknown parameter, when config compiles, then validation fails naming the parameter
  - Given a valid plugin block, when the pipeline starts, then the plugin registers and its type entrypoint runs
- `PLG-UC02` [P2] Plugin author ships a shared-concurrency output receiving batches from multiple workers (PLG-R04, PLG-R05, PLG-R06)
  - Given an output declared concurrency shared, when two workers deliver batches, then both calls may run in parallel with metrics collected per call

## events (EVT) - Event data model covering field access, reserved fields (@timestamp, tags), cancellation, timestamp and tag parse failure tagging.
- **Event**: data, @timestamp, tags, cancelled
- States Event: created -> filtered -> queued -> delivered | cancelled | dropped
- `EVT-R01` An event is an ordered map of fields plus a reserved @timestamp field holding the event time as a LogStash::Timestamp.
- `EVT-R02` The tags field holds a list of string tags used for routing and identification; tags must be scalar string values.
- `EVT-R03` Setting @timestamp from an unparseable value moves the original value to a failure field and adds the _timestampparsefailure tag.
- `EVT-R04` Setting tags from an invalid type moves the original value aside and adds the _tagsparsefailure tag.
- `EVT-R05` An event can be cancelled, which removes it from further processing without an explicit drop; it can later be uncancelled.
- `EVT-R06` Field references in config (e.g. [field][subfield]) resolve nested values and support escape styles for special characters.
- `EVT-R07` Events are cloned when a filter needs to fork one event into several independent copies.
- `EVT-R08` Events serialize to JSON-compatible structures for queue persistence and output encoding via codecs.

**Stories:**
- `EVT-UC01` [P1] Input creates events with @timestamp and tags, filters mutate fields, outputs serialize them (EVT-R01, EVT-R02, EVT-R08)
  - Given an input producing a record, when the event is created, then it carries @timestamp and a data map
  - Given an output with a json codec, when the event is delivered, then it serializes to a JSON object
- `EVT-UC02` [P2] A filter sets @timestamp to garbage and the event survives with failure tagging (EVT-R03, EVT-R04, EVT-R05)
  - Given a date filter producing an invalid timestamp, when it is assigned, then the original value is preserved under a failure field and the failure tag is added
  - Given a filter cancelling an event, when the batch continues, then the event is excluded from downstream stages

## filters (FLT) - Filter plugin contract and the semantics of common transformation filters (grok, mutate, date, drop, clone) applied per event in worker threads.
- **FilterPlugin**: name, params, concurrency
- States FilterPlugin: registered -> running -> closed
- `FLT-R01` Filters execute per event in config order inside worker threads between the input batch and the output stage.
- `FLT-R02` A filter returns modified event(s) to continue, or nil to drop the event from the pipeline; filters may emit zero, one or many events per input event.
- `FLT-R03` Conditional if expressions on filter and output blocks gate execution per event using field references and comparison operators.
- `FLT-R04` The grok filter parses a text field with named patterns and writes extracted captures into target fields, tagging failures on mismatch.
- `FLT-R05` The mutate filter applies add, remove, replace, rename, copy, uppercase, lowercase, strip, split and merge operations on event fields.
- `FLT-R06` The date filter parses a field value into @timestamp using a configurable format, preserving the original on failure.
- `FLT-R07` The drop filter discards events matching configured conditions on field values or tags.
- `FLT-R08` The clone filter duplicates an event so downstream filters can process variants independently before they reconverge.
- `FLT-R09` Filters that support multi_filter process a whole batch at once for efficiency while preserving per-event semantics.
- `FLT-R10` Filter failures are logged and counted in metrics; a crashing filter does not silently corrupt the batch.

**Stories:**
- `FLT-UC01` [P1] Operator parses unstructured logs with grok then mutates fields before output (FLT-R01, FLT-R02, FLT-R04, FLT-R05)
  - Given a grok filter matching a log line, when an event passes, then captured fields are added to the event
  - Given a grok pattern that does not match, when the event is processed, then the event continues with a failure tag
- `FLT-UC02` [P1] Operator drops health-check noise and clones events for dual routing (FLT-R07, FLT-R08, FLT-R03)
  - Given a drop filter on path /health, when a matching event arrives, then it never reaches the output
  - Given a clone filter, when one event enters, then two independent copies continue downstream

## outputs (OUT) - Output plugin contract covering batch delivery, concurrency modes, retry behavior, dead-letter queue and conditional routing.
- **OutputPlugin**: name, params, concurrency, retry settings
- **DeliveryBatch**: events, worker
- States OutputPlugin: registered -> running -> closed | failed
- `OUT-R01` Outputs receive events in batches produced by worker threads through receive or multi_receive depending on the plugin implementation.
- `OUT-R02` An output declared concurrency shared tolerates simultaneous calls from multiple workers; concurrency single serializes all calls through one thread.
- `OUT-R03` An output raises an exception or returns an error to signal retryable failure; the worker loop retries according to the queue and retry policy.
- `OUT-R04` Conditional if expressions on output blocks route only matching events to that output.
- `OUT-R05` With the dead letter queue enabled, events that fail delivery after retries are written to a local DLQ for later inspection and replay.
- `OUT-R06` The DLQ enforces a max byte size with a storage policy of drop_newer or drop_older deciding which events are sacrificed when full.
- `OUT-R07` DLQ writes are batched and flushed on configurable intervals; a retain.age setting bounds how long entries are kept.
- `OUT-R08` Outputs encode events through an optional codec (e.g. json, plain) before transmission.
- `OUT-R09` Output metrics record event counts, duration and failure counts per plugin instance for observability.

**Stories:**
- `OUT-UC01` [P1] Operator ships events to Elasticsearch with retries and DLQ for poison events (OUT-R01, OUT-R03, OUT-R05, OUT-R06)
  - Given an elasticsearch output and an unreachable cluster, when delivery fails repeatedly, then events accumulate in the DLQ up to its size policy
  - Given the cluster recovers, when the DLQ is replayed, then retained events are delivered again
- `OUT-UC02` [P2] Two outputs with different if conditions receive disjoint event subsets (OUT-R04, OUT-R08)
  - Given two outputs with mutually exclusive if conditions, when a batch flows, then each event reaches only the matching output

## queue (QUE) - Queueing layer covering memory versus persisted queue, page/checkpoint mechanics, capacity limits, drain behavior and crash recovery.
- **Queue**: type, capacity, page capacity, checkpoint settings
- States Queue: configured -> active -> drained | stopped
- `QUE-R01` queue.type selects between memory (in-heap, lost on crash) and persisted (on-disk acked queue surviving restarts); memory is the default.
- `QUE-R02` The persisted queue stores events in fixed-size pages under path.queue with page_capacity defaulting to 64mb.
- `QUE-R03` queue.max_bytes caps total persisted queue size (default 1024mb) and queue.max_events caps event count, with 0 meaning unlimited.
- `QUE-R04` Acknowledgements are checkpointed after configurable counts of acks and writes or a time interval, bounding replay scope on crash.
- `QUE-R05` queue.checkpoint.retry controls whether failed checkpoint writes are retried, trading durability for availability.
- `QUE-R06` queue.compression optionally compresses persisted pages with levels none, speed, balanced, size or disabled.
- `QUE-R07` queue.drain makes the pipeline wait for the queue to empty before shutting down, used mainly with the memory queue.
- `QUE-R08` On startup the persisted queue replays unacknowledged pages from the last checkpoint, recovering events written before a crash.
- `QUE-R09` When the persisted queue reaches capacity, input ingestion is throttled until workers acknowledge enough events to free space.
- `QUE-R10` pipeline.buffer.type selects heap or direct memory for in-flight batch buffers, trading GC pressure for off-heap capacity.

**Stories:**
- `QUE-UC01` [P1] Operator enables persisted queue so a crash does not lose in-flight events (QUE-R01, QUE-R02, QUE-R08)
  - Given queue.type persisted and events written but not yet acked, when Logstash crashes and restarts, then those events are replayed from disk
  - Given queue.type memory, when the process dies, then queued events are lost
- `QUE-UC02` [P2] Queue fills under load and inputs throttle instead of dropping data (QUE-R03, QUE-R04, QUE-R09)
  - Given max_bytes reached and outputs stalled, when inputs keep producing, then ingestion slows until acks free capacity

## config (CFG) - Configuration model covering logstash.yml settings, pipelines.yml multi-pipeline definitions, config string/path sources, hot reload and the REST API surface.
- **NodeSettings**: path.config, config.string, path.data, node.name
- **PipelineDefinition**: pipeline.id, pipeline.workers, config source, queue overrides
- States PipelineDefinition: declared -> validated -> created | rejected
- `CFG-R01` logstash.yml holds node-wide settings such as path.config, path.data, node.name, api.* and queue defaults; pipelines.yml holds a list of pipeline definitions.
- `CFG-R02` Each pipelines.yml entry must declare a unique pipeline.id and may override any pipeline setting including workers, batch size and queue.type.
- `CFG-R03` A pipeline's config source is either config.string inline or path.config pointing to .conf files; the two are mutually exclusive.
- `CFG-R04` A config string missing an input block gets a default stdin input with a warning, and one missing an output block gets a default stdout output.
- `CFG-R05` config.reload.automatic periodically re-reads config files and reloads pipelines; it cannot be combined with config.string.
- `CFG-R06` The REST API binds to 127.0.0.1 on a port in the 9600-9700 range by default and can be disabled or protected with basic auth and TLS.
- `CFG-R07` API endpoints expose node stats, pipeline stats, plugin listings and hot-pipeline operations under documented namespaces.
- `CFG-R08` Invalid settings names or out-of-range values fail at startup with an error naming the setting.
- `CFG-R09` Deprecated settings remain accepted through aliases but emit deprecation warnings.
- `CFG-R10` Log output format is selectable between plain and JSON with configurable level from fatal to trace.

**Stories:**
- `CFG-UC01` [P1] Operator defines two pipelines in pipelines.yml with separate ids and config strings (CFG-R01, CFG-R02, CFG-R03)
  - Given pipelines.yml with two entries each having pipeline.id, when Logstash starts, then two independent pipelines run
  - Given an entry with both config.string and path.config, when config loads, then it is rejected as conflicting
- `CFG-UC02` [P2] Operator edits a pipeline config file and automatic reload picks it up (CFG-R05, CFG-R04)
  - Given config.reload.automatic true and a file-based pipeline, when the file changes, then the pipeline reloads within the configured interval
  - Given a config string without an output block, when it compiles, then a default stdout output is added with a warning

## Non-functional
- `NF01` Batches are capped at pipeline.batch.size events and pipeline.batch.delay milliseconds so latency stays bounded under low volume.
- `NF02` The persisted queue checkpoints acknowledgements at configurable ack/write counts and intervals, bounding replay after a crash.
- `NF03` The REST API defaults to localhost binding on a restricted port range, minimizing accidental exposure.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream elastic/logstash at commit 5c82d635467b27742814c44a4c54c8a9fa8b9e22 on branch main.
- `A02` Coverage targets logstash-core (Java pipeline engine plus Ruby agent layer); bundled plugin gems are abstracted to their contract.
- `A03` x-pack features are excluded; the OSS agent is the extraction target.

## Constraints
- **team**: na: upstream open-source project; no single delivery team constraint applies to the extracted behavior
- **deadline**: na: no deadline; spec describes existing shipped behavior
- **budget_monthly**: na: no budget constraint; open-source codebase
- **infra_allowed**: ['local dev', 'CI', 'containers']
- **infra_forbidden**: ['managed elastic cloud dependency for core operation']

## Technical plan
- **runtime**: JVM (Java) with pipeline worker threads and plugin-isolated filter/output workers
- **pipeline**: inputs -> bounded queue -> filter workers -> output workers, batches capped by size and delay
- **queue**: in-memory or persistent ACKed queue with page checkpoints bounding replay after crash
- **plugins**: input/filter/output/codec plugin API with per-plugin concurrency settings
- **config**: logstash.yml node settings plus pipelines.yml or path.config pipeline definitions
- **api**: REST API bound to localhost on a restricted port range
- `D01` JVM pipeline with worker threads over a bounded persisted queue
  - because: NF02 the persisted queue checkpoints acknowledgements bounding replay; NF03 keeps the REST API localhost-only
  - rejected: in-memory-only queue or single-threaded event loop
  - accepted_loss: JVM footprint versus lightweight agents
  - revisit_when: edge deployments need a smaller runtime
- `D02` Plugin architecture with per-plugin concurrency
  - because: isolated workers prevent a slow output from blocking filter progress
  - rejected: monolithic single-pipeline executor
  - accepted_loss: plugin API surface and versioning to maintain
  - revisit_when: plugin sandboxing or isolation guarantees are required
- `D03` Batched delivery capped by pipeline.batch.size and pipeline.batch.delay
  - because: NF01 keeps latency bounded under low volume while amortizing output cost
  - rejected: per-event flush to outputs
  - accepted_loss: slight added latency up to batch delay
  - revisit_when: sub-second end-to-end latency becomes a hard SLA

## Data model
- **NodeSettings**: path.config, config.string, path.data, node.name
- **PipelineDefinition**: pipeline.id, pipeline.workers, config source, queue overrides
  - pipeline.id -> Pipeline (many-to-one)
- **Event**: data, @timestamp, tags, cancelled
- **FilterPlugin**: name, params, concurrency
  - name -> Plugin (many-to-one)
- **OutputPlugin**: name, params, concurrency, retry settings
  - name -> Plugin (many-to-one)
  - worker -> DeliveryBatch (one-to-many)
- **DeliveryBatch**: events, worker
  - events -> Event (one-to-many)
- **Pipeline**: id, workers, batch size, batch delay, queue type, ordered
  - queue type -> Queue (many-to-one)
- **Plugin**: type, name, params, id
- **Queue**: type, capacity, page capacity, checkpoint settings

## Contracts
- Contract `ingest-events` [queue] filebeat -> pipeline (QUE-R01, QUE-R02, QUE-R03, QUE-R04, QUE-R05, EVT-R01, EVT-R02, EVT-R03, PL-R01, PL-R02)
  - idempotency: inputs ACK only after the queue accepts the event batch
  - on_failure: persisted queue buffers events; ACK checkpoint bounds replay on restart
- Contract `filter-events` [event] pipeline -> filters (PL-R03, PL-R04, PL-R05, FLT-R01, FLT-R02, FLT-R03, FLT-R04, FLT-R05, FLT-R06, FLT-R07, FLT-R08, FLT-R09, FLT-R10)
  - idempotency: filters are stateless per event unless configured otherwise
  - on_failure: failing filter drops or tags event per plugin config; pipeline continues
- Contract `deliver-output` [queue] outputs -> elasticsearch -> kafka (OUT-R01, OUT-R02, OUT-R03, OUT-R04, OUT-R05, OUT-R06, OUT-R07, OUT-R08, OUT-R09, QUE-R06, QUE-R07, QUE-R08, QUE-R09, QUE-R10)
  - idempotency: delivery batches retried as a unit; per-event failures handled by codec
  - on_failure: retry with backoff per output config; dead-letter or drop after retries
- Contract `manage-pipeline` [http] rest-client -> config (CFG-R01, CFG-R02, CFG-R03, CFG-R04, CFG-R05, CFG-R06, CFG-R07, CFG-R08, CFG-R09, CFG-R10, PLG-R01, PLG-R02, PLG-R03, PLG-R04, PLG-R05, PLG-R06, PLG-R07, PLG-R08, PLG-R09, PLG-R10)
  - idempotency: GET monitoring endpoints read-only; pipeline reload explicit
  - on_failure: API bound to localhost limits exposure; errors returned as JSON

---
Gate status: OK
