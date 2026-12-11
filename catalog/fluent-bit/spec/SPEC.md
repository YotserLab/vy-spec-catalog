# Spec (generated; do not edit)

**Lightweight log processor collecting records via inputs, transforming them via filters and forwarding chunks to outputs with optional filesystem buffering.**  (size M)

**Users:** operator: Engineer or platform team that writes the fluent-bit configuration (service, input, filter, output, parser sections) and runs the daemon; downstream_system: External service or pipeline that receives forwarded records (e.g. another fluent-bit, a database, a cloud service); operator_api: Operator tooling that queries the built-in HTTP metrics and health endpoints

**Scope:** input plugin lifecycle, record-to-chunk append, tag assignment and memory/rate-gate ingestion limits; filter plugin execution order, modify/drop semantics and the core filter set (grep, modify, parser, nest, lua, rewrite_tag, multiline, record_modifier); output plugin routing by tag match rules, per-route delivery state, retry with backoff and flush semantics; chunk lifecycle, memory versus filesystem storage, backlog recovery after restart and buffer size limits; classic and YAML configuration format, service settings, parser and multiline-parser sections

**Out of scope:** plugin-specific wire formats and protocol details of individual inputs and outputs beyond delivery semantics; Kubernetes filter and cloud-specific enrichment internals; WASM, FTS and other experimental processor internals; Calyptia commercial extensions under plugins/custom_calyptia; TLS certificate generation and secret management details of each plugin; Prometheus metrics exposition format details beyond endpoint existence

## inputs (IN) - Input plugin lifecycle, record collection into tagged chunks and ingestion backpressure limits (memory buffer and rate gate).
- **InputInstance**: plugin, tag, chunk_size, chunk_timeout, mem_buf_limit, processors, rate_gate limits
- **EventRecord**: fields, timestamp
- States InputInstance: initializing -> running -> paused -> running | stopping | stopped
- `IN-R01` Each input section in the configuration instantiates one plugin instance with its own parameters and lifecycle from init to destroy.
- `IN-R02` Every event produced by an input is appended to the chunk associated with its configured tag; different tags create independent chunks.
- `IN-R03` A chunk is handed to the router when it reaches its configured chunk size or has been idle for the configured flush timeout.
- `IN-R04` When an input's buffered in-memory data exceeds mem_buf_limit, ingestion is paused and resumes only after buffered data drops below the rate-gate resume ratio.
- `IN-R05` rate_gate limits bytes and records per sliding window independently; exceeding a limit pauses ingestion until the measured rate falls below the resume ratio.
- `IN-R06` Input plugins that support the processors option run each configured processor chain on every record before appending it to the chunk.
- `IN-R07` An input plugin that fails initialization aborts engine startup with an error instead of running a degraded pipeline.
- `IN-R08` A runtime collection error in one input is logged and retried on the plugin schedule without terminating the other inputs.

**Stories:**
- `IN-UC01` [P1] Operator configures a tail input watching a log file and events flow into tagged chunks (IN-R01, IN-R02, IN-R03)
  - Given a valid input section, when the engine starts, then one plugin instance collects events into chunks of its tag
  - Given two inputs with different tags, when both produce events, then separate chunks exist per tag
- `IN-UC02` [P1] Engine applies backpressure when an input buffers more than its memory limit (IN-R04, IN-R05)
  - Given mem_buf_limit reached and outputs stalled, when the input keeps producing, then ingestion pauses until buffered data drains below the resume ratio
  - Given rate_gate bytes limit exceeded, when the window rate falls below resume_ratio, then ingestion resumes automatically

## filters (FLT) - Filter plugin chain applied to chunks between inputs and outputs, covering drop/modify semantics and the core transformation filters.
- **FilterInstance**: plugin, match, match_regex, config
- **Record**: fields, tag
- States FilterInstance: configured -> active -> disabled
- `FLT-R01` Filter instances run on each chunk in the order their sections appear in the configuration, after the input append and before routing to outputs.
- `FLT-R02` A filter instance only processes chunks whose tag matches its match or match_regex rule; non-matching chunks pass through untouched.
- `FLT-R03` A filter callback returns one of modified, drop or no-modify; drop discards the record, modified forwards the changed record and no-modify forwards the original.
- `FLT-R04` The grep filter keeps only records matching every configured condition, where each condition is a regex match on a record field possibly negated by an exclude flag.
- `FLT-R05` The modify filter applies add, set and remove operations on record keys through record accessor paths that support nested keys.
- `FLT-R06` The rewrite_tag filter retags a record when a configured regex matches its input, so downstream routes select different outputs.
- `FLT-R07` The parser filter parses one record field with a named parser and merges result keys into the record; on parse failure the record survives according to preserve_data and preserve_key options.
- `FLT-R08` Nest, alias and lift style operations reshape record objects by moving values between nested paths and flat keys through record accessor paths.
- `FLT-R09` The Lua filter executes a configured Lua script per record and interprets its return code to keep, modify or drop the record.
- `FLT-R10` The multiline filter concatenates continuation lines into a single record until a configured terminating regex matches.
- `FLT-R11` The record_modifier filter appends or removes configured fields on records when chunks are flushed, without dropping records.

**Stories:**
- `FLT-UC01` [P1] Operator chains grep and modify filters to keep only error lines and enrich them (FLT-R01, FLT-R03, FLT-R04, FLT-R05)
  - Given a grep filter with a level=error condition and a modify filter adding a field, when a chunk passes, then only matching records reach the output with the added field
  - Given a record failing the grep condition, when the filter runs, then the record is dropped before routing
- `FLT-UC02` [P2] Operator parses a raw log field and routes by rewritten tag (FLT-R06, FLT-R07)
  - Given a parser filter configured with a JSON parser on the log key, when a chunk passes, then parsed keys merge into each record
  - Given rewrite_tag with a regex rule matching severity, when a record matches, then its tag changes and a different output route receives it

## outputs (OUT) - Output plugin routing by tag match, per-route delivery state, retry scheduling and flush semantics toward downstream systems.
- **OutputInstance**: plugin, match, match_regex, retry_limit, timeout, compression, workers, format
- States OutputInstance: configured -> active -> paused | failed | stopped
- `OUT-R01` Each output section instantiates one plugin instance; a match or match_regex rule selects which tags route to it and a missing rule matches all tags.
- `OUT-R02` The same chunk may be delivered to multiple output instances, each keeping independent delivery state and retry counters per route.
- `OUT-R03` An output callback returns ok, retry, error or drop; retry requests a later redelivery, error is a permanent failure and drop discards the chunk for that route.
- `OUT-R04` A retry reschedules the chunk with exponential backoff plus full jitter; the attempt counter is tracked per output instance on the task.
- `OUT-R05` When a task's retry attempts for an output reach its retry_limit, rescheduling for that output stops; unlimited and none are expressed as special retry_limit values.
- `OUT-R06` A failed output does not prevent the same chunk from being delivered to other matched outputs.
- `OUT-R07` When a task has only one remaining route and it fails with filesystem storage enabled, the underlying input chunk is marked down so it can be recovered later.
- `OUT-R08` Outputs that require peer acknowledgement (e.g. forward protocol) treat a missing or negative acknowledgement as a retryable failure.
- `OUT-R09` Network timeouts for connect, read and write default to the global net service settings and can be overridden per output plugin.
- `OUT-R10` Outputs may compress outgoing payloads when a compression option is configured and serialize records in a chosen format such as msgpack or JSON.

**Stories:**
- `OUT-UC01` [P1] Operator routes all tags to an HTTP output and failed sends are retried (OUT-R01, OUT-R03, OUT-R04, OUT-R05)
  - Given an output with match *, when a chunk flushes, then the plugin attempts delivery once per flush cycle
  - Given the endpoint returns an error, when the callback signals retry, then the task is rescheduled with backoff until retry_limit is reached
- `OUT-UC02` [P1] One chunk fans out to two outputs with independent failure handling (OUT-R02, OUT-R06, OUT-R07)
  - Given two outputs matching the same tag and one failing, when the chunk flushes, then the healthy output still receives it while the failed one retries independently

## storage (STO) - Chunk persistence model covering memory versus filesystem storage, buffer limits, backlog recovery and input pause on over-limit.
- **InputChunk**: tag, data, fs_path, state, ref_count
- **StorageManager**: type, path, sync, total_limit_size
- States InputChunk: staged -> queued -> in_flight -> completed | down | deleted
- `STO-R01` Chunks are buffered in memory by default; setting storage.type to filesystem moves chunk contents to files under the configured storage.path.
- `STO-R02` A chunk tracks a lifecycle from staged through queued and in-flight to completed, with filesystem chunks additionally counted as up or down in memory.
- `STO-R03` When a task fails on its last remaining route and filesystem storage is enabled, the chunk is persisted to disk before rescheduling.
- `STO-R04` storage.total_limit_size caps the total size of the filesystem buffer; exceeding it pauses input ingestion until space is freed.
- `STO-R05` storage.sync controls how aggressively chunk files are flushed to disk, trading durability for write performance.
- `STO-R06` On startup, unfinished filesystem chunks from a previous run are recovered as backlog and re-flushed to their matching outputs.
- `STO-R07` When an input's queued filesystem chunks exceed its configured limit, ingestion for that input pauses until the queue drains.
- `STO-R08` Chunk deletion happens only after all routes referencing it complete or the chunk is explicitly dropped.

**Stories:**
- `STO-UC01` [P1] Operator enables filesystem storage so restarts do not lose pending data (STO-R01, STO-R03, STO-R06)
  - Given storage.type filesystem and an output that keeps failing, when the process restarts, then pending chunks reload and are retried
  - Given a task on a single failing route, when the output returns retry, then the chunk file is written down before rescheduling
- `STO-UC02` [P2] Buffer limit protects the host from unbounded disk or memory growth (STO-R04, STO-R07)
  - Given storage.total_limit_size reached, when inputs keep producing, then ingestion pauses until chunks are delivered

## config (CFG) - Configuration file formats, service-level settings, parser and multiline-parser sections, and shutdown ordering.
- **ServiceConfig**: flush, grace, daemon, log_level, http_server, storage settings
- **PipelineSection**: type, name, parameters
- States PipelineSection: parsed -> validated -> instantiated | rejected
- `CFG-R01` Configuration is loaded from a classic INI-style file or a YAML document; sections of type SERVICE, INPUT, FILTER, OUTPUT, PARSER and MULTILINE_PARSER define the pipeline.
- `CFG-R02` Service settings control the flush period, shutdown grace time, daemon mode, log level and the built-in HTTP server port for metrics and health.
- `CFG-R03` match and match_regex on filter and output sections select which tags a plugin instance processes, supporting wildcards and regular expressions.
- `CFG-R04` Parser sections define named parsers of types such as regex, json, ltsv, csv and logfmt with configurable key_name, time_key and time_format reused by filters and inputs.
- `CFG-R05` Multiline parser sections define state machines of regex rules that group continuation lines into a single record before further processing.
- `CFG-R06` A section naming an unknown plugin or carrying invalid parameters fails configuration validation and prevents startup.
- `CFG-R07` Environment variables can be referenced in configuration values and are expanded at load time.
- `CFG-R08` On graceful shutdown inputs stop collecting first, pending chunks flush until the grace period expires, then outputs close and the engine exits.
- `CFG-R09` The same pipeline can also be described entirely through command-line flags naming input, filter and output plugins inline.

**Stories:**
- `CFG-UC01` [P1] Operator writes a fluent-bit.conf with service, input, filter, output and parser sections (CFG-R01, CFG-R02, CFG-R04, CFG-R06)
  - Given a valid conf file, when fluent-bit starts, then each section instantiates its plugin in order
  - Given a section with an unknown plugin name, when config loads, then startup fails with an error naming the section
- `CFG-UC02` [P2] Operator routes tags with match rules and formats timestamps via parser time_key (CFG-R03, CFG-R04)
  - Given an output with match app.*, when a chunk tagged app.nginx flushes, then it is delivered; a chunk tagged sys.log is not

## Non-functional
- `NF01` Retries for a failed delivery use exponential backoff with full jitter capped by the scheduler limits, so repeated failures do not hammer a down endpoint.
- `NF02` Filesystem storage guarantees that retried or pending chunks survive process restart and are re-flushed as backlog.
- `NF03` Input ingestion pauses automatically when memory or filesystem buffers exceed configured limits, trading latency for bounded memory use.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream fluent/fluent-bit at commit 15b023c2a804cec94f2d8ffa9c6e28fd4b1c4bf7 on branch master.
- `A02` Coverage focuses on the core engine (src/) plus the semantics of widely used plugins; individual plugin protocols are abstracted.
- `A03` The built-in HTTP server exposes metrics and health endpoints; authentication of those endpoints is a deployment concern.

## Constraints
- na: extraction describes upstream engine behavior; deployment constraints (team, budget, infra) are operational, not product rules

## Technical plan
- **engine**: C single binary with a plugin ABI for inputs, filters and outputs
- **pipeline**: tag-matched flow: input plugins -> filter chain -> output plugins
- **buffering**: in-memory chunks plus filesystem storage with ref_counted chunks that survive restart
- **delivery**: at-least-once retries with exponential backoff and full jitter, capped by scheduler limits
- **config**: classic or YAML sections (SERVICE, INPUT, FILTER, OUTPUT) with per-plugin parameters
- **observability**: built-in HTTP server for health, metrics and trace endpoints
- `D01` C engine core behind a stable plugin ABI
  - because: the upstream engine targets edge and daemon deployments where a small static binary matters; constraints leave deployment open
  - rejected: JVM or VM-based agent runtime
  - accepted_loss: plugin ABI constrains some integrations and complicates debugging
  - revisit_when: plugin ecosystem needs features the ABI cannot express
- `D02` Filesystem-backed chunk storage for retries and backpressure
  - because: NF02: retried or pending chunks survive process restart and re-flush as backlog
  - rejected: memory-only queues
  - accepted_loss: disk I/O overhead and fs_path management
  - revisit_when: ephemeral high-throughput workloads prefer pure memory buffering
- `D03` At-least-once delivery with jittered backoff
  - because: NF01 protects down endpoints from retry storms; duplicates are acceptable downstream
  - rejected: exactly-once semantics
  - accepted_loss: downstream consumers must tolerate duplicate records
  - revisit_when: primary destinations offer idempotent ingestion keys

## Data model
- **ServiceConfig**: flush, grace, daemon, log_level, http_server, storage settings
- **PipelineSection**: type, name, parameters
- **FilterInstance**: plugin, match, match_regex, config
  - match -> InputInstance (many-to-many)
- **Record**: fields, tag
- **InputInstance**: plugin, tag, chunk_size, chunk_timeout, mem_buf_limit, processors, rate_gate limits
- **EventRecord**: fields, timestamp
- **OutputInstance**: plugin, match, match_regex, retry_limit, timeout, compression, workers, format
  - match -> InputInstance (many-to-many)
- **InputChunk**: tag, data, fs_path, state, ref_count
  - tag -> InputInstance (many-to-one)
- **StorageManager**: type, path, sync, total_limit_size

## Contracts
- Contract `collect-inputs` [event] log-sources -> inputs (IN-R01, IN-R02, IN-R03, IN-R04, IN-R05, IN-R06, IN-R07, IN-R08)
  - idempotency: input plugins track offsets where the source supports it
  - on_failure: plugin-level reconnect or retry per configuration
- Contract `pipeline-flow` [event] inputs -> filters -> outputs (FLT-R01, FLT-R02, FLT-R03, FLT-R04, FLT-R05, OUT-R01, OUT-R02)
  - idempotency: records carry tags; filters may drop or mutate them
  - on_failure: backpressure pauses ingestion when buffers exceed limits (NF03)
- Contract `deliver-output` [event] outputs -> kafka -> opensearch -> s3-compatible-storage -> loki (OUT-R03, OUT-R04, OUT-R05, OUT-R06, OUT-R07, OUT-R08, OUT-R09, OUT-R10)
  - idempotency: at-least-once; chunk state prevents loss but not duplicates
  - on_failure: exponential backoff with full jitter up to retry_limit; chunks retried from filesystem storage
- Contract `persist-buffer` [queue] storage -> outputs (STO-R01, STO-R02, STO-R03, STO-R04, STO-R05, STO-R06, STO-R07, STO-R08)
  - idempotency: chunk ref_count tracks in-flight deliveries
  - on_failure: fsync per sync setting; corrupted chunks quarantined on recovery

---
Gate status: OK
