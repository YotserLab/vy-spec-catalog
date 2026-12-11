# Spec (generated; do not edit)

**Extensible metrics collection agent that gathers measurements from inputs on a schedule, transforms them through processors and aggregators, and ships them to outputs in batches.**  (size L)

**Users:** operator: Engineer who writes the telegraf.conf TOML (inputs, outputs, processors, aggregators, parsers) and runs the agent as a service; plugin_author: Contributor who writes or configures input, output, processor or parser plugins; downstream_system: Time-series database or message system (InfluxDB, Prometheus, Kafka, cloud monitoring) that receives batched metrics

**Scope:** agent lifecycle: TOML config loading, interval/precision/flush scheduling, service inputs, signals and shutdown; input plugin contract: Gather/Start model, metric shape (name, tags, fields, timestamp, type), parsers and secretstore references; processor and aggregator chains: ordering, filter actions, two-pass aggregation around aggregators; output delivery: per-output buffers, batch sizing, transactions, retries, partial write errors, serializers and persisters

**Out of scope:** Per-plugin collection logic for the hundreds of input and output plugins beyond the shared contracts; SNMP translator specifics, Starlark runtime internals and plugin SDK details; Docker/Kubernetes deployment manifests, packaging and release tooling; External secretstore backend protocols (Vault, GCP, systemd) beyond reference resolution; UI or management interfaces; telegraf is a headless agent

## agent (AG) - Agent lifecycle and scheduling — TOML config loading, gather intervals and jitter, timestamp precision, service inputs, secretstore resolution and shutdown.
- **AgentConfig**: interval, flush_interval, flush_jitter, precision, hostname, quiet, round_interval
- **RunningInput**: plugin, interval, precision, state
- **RunningOutput**: plugin, flush_interval, flush_jitter, state
- **Metric**: name, tags, fields, timestamp, type
- **SecretStore**: provider, references
- States RunningInput: configured -> started -> gathering -> stopped
- States RunningOutput: configured -> connected -> flushing -> stopped
- `AG-R01` Configuration is TOML loaded from telegraf.conf; multiple config files merge in order and [[inputs]], [[outputs]] and [[processors]] blocks instantiate plugins.
- `AG-R02` agent.interval defaults to 10 seconds and sets the default gather interval for inputs; each input can override it.
- `AG-R03` agent.flush_interval defaults to 10 seconds and controls how often output buffers are written; each output can override it.
- `AG-R04` agent.flush_jitter adds a random delay up to the configured value to each flush to avoid synchronized writes.
- `AG-R05` Timestamps are rounded to a precision derived from the interval: sub-second intervals yield millisecond or microsecond precision, otherwise one second.
- `AG-R06` A per-input or per-agent precision setting overrides the derived rounding precision.
- `AG-R07` Regular inputs gather on a ticker; if a Gather call exceeds the interval a warning is logged and the next tick is skipped rather than overlapping.
- `AG-R08` Service inputs run continuously via Start and push metrics through an accumulator instead of gathering on a ticker.
- `AG-R09` Config values may reference secrets as @provider:path strings resolved through configured secretstores at load time.
- `AG-R10` On SIGTERM or SIGINT the agent stops inputs, waits for in-flight gathers, flushes remaining buffered metrics and exits.
- `AG-R11` The --test flag validates the config and prints a sample of what would be collected without running the agent.
- `AG-R12` agent.hostname sets the host tag on emitted metrics and defaults to the operating system hostname.
- `AG-R13` Metrics passing through processors can be filtered before or after aggregators via skip_processors_before_aggregators and skip_processors_after_aggregators.

**Stories:**
- `AG-UC01` [P1] Operator configures inputs and outputs in TOML and the agent collects and ships metrics (AG-R01, AG-R02, AG-R03)
  - Given a valid telegraf.conf, when the agent starts, then each input gathers on its interval and outputs flush on theirs
  - Given an input with its own interval, when the agent runs, then that input uses its override instead of agent.interval
- `AG-UC03` [P1] Operator keeps credentials out of the config file (AG-R09)
  - Given a secretstore provider configured, when config contains @provider references, then they resolve at load without exposing values in logs
- `AG-UC02` [P2] Operator validates config safely before deploying (AG-R11)
  - Given a broken config, when --test runs, then it reports the error without starting collection
- `AG-UC04` [P2] Agent shuts down cleanly without losing buffered metrics (AG-R10)
  - Given buffered metrics at shutdown, when SIGTERM arrives, then outputs flush remaining metrics before exit

## inputs (IN) - Input plugin contract — Gather-based collection, the metric model (name, tags, fields, type, timestamp), parsers and self-monitoring.
- **InputPlugin**: name, gather, parsers, service
- **Metric**: name, timestamp, tags, fields, type, measurement
- **Parser**: format, config, metric_name
- **Accumulator**: input, precision, errors
- States Metric: created -> tagged -> typed -> emitted
- States InputPlugin: configured -> gathering -> erroring -> stopped
- `IN-R01` A regular input implements Gather(accumulator) which is called once per interval and adds zero or more metrics.
- `IN-R02` A metric has a name, a timestamp, string tags, typed fields (integer, unsigned, float, string, boolean) and an optional measurement.
- `IN-R03` Metrics added through the accumulator automatically carry the input plugin name as a tag.
- `IN-R04` Field types are inferred from Go values unless explicitly declared; mixed types in one field degrade to string.
- `IN-R05` Parsers such as json, csv, grok, influx and prometheus convert raw input payloads into metrics inside an input.
- `IN-R06` A parser error on one record does not stop the input; the error is counted and reported through the accumulator.
- `IN-R07` Each input instance can be enabled or disabled and multiple instances of the same plugin may run with different configs.
- `IN-R08` Self-monitoring and internal plugins report agent health metrics through the same metric pipeline.
- `IN-R09` An input returning a FatalError from Start causes the plugin to shut down without crashing the agent.
- `IN-R10` Gather errors are accumulated as errors on the input rather than aborting the whole agent loop.

**Stories:**
- `IN-UC01` [P1] Operator enables an input that polls a service each interval (IN-R01, IN-R02, IN-R03)
  - Given an input plugin, when each tick fires, then Gather adds metrics tagged with the plugin name
  - Given a metric with mixed value types, when it is emitted, then field types follow the declared or inferred type
- `IN-UC02` [P2] Operator parses unstructured logs into metrics (IN-R05, IN-R06)
  - Given a json parser on an input, when a log line arrives, then fields become metric fields
  - Given a malformed line, when parsing fails, then the error is counted and the input keeps running
- `IN-UC03` [P3] Plugin author implements a new input (IN-R01, IN-R09, IN-R10)
  - Given a FatalError from Start, when the plugin initializes, then only that plugin shuts down

## processors (PR) - Processor and aggregator chains — ordered per-metric transformations, filter actions, and two-pass aggregation around aggregator plugins.
- **RunningProcessor**: name, order, config
- **RunningAggregator**: name, period, config
- **ProcessorFilter**: action, metric_pass, field_pass, tag_pass
- **Metric**: name, tags, fields, timestamp
- States Metric: input -> pre_aggregator_processors -> aggregators -> post_aggregator_processors -> outputs
- States RunningProcessor: configured -> started -> stopped
- `PR-R01` Processors run between inputs and outputs in the order they appear in config or by explicit order setting.
- `PR-R02` Each metric passes through every processor in sequence; a processor may modify fields, tags, name and timestamp or drop the metric.
- `PR-R03` Filter processors use pass or drop actions on metric, field and tag name patterns; an empty filter list passes everything.
- `PR-R04` When both aggregators and processors exist, processors run twice: once before and once after aggregation, unless skip flags remove a pass.
- `PR-R05` skip_processors_before_aggregators and skip_processors_after_aggregators cannot both be true; the config is rejected.
- `PR-R06` Aggregators such as basicstats, derivative, merge, minmax, quantile and histogram compute across metrics over their period and emit aggregate metrics.
- `PR-R07` Aggregator output metrics are themselves processed by the post-aggregator processor pass before reaching outputs.
- `PR-R08` Specialized processors include defaults, converter, rename, regex, scale, timestamp, topk, starlark and lookup for common transformations.
- `PR-R09` A processor returning an error drops the metric and records the error on the accumulator.
- `PR-R10` Starlark and script processors execute user-defined transformations inside a restricted runtime rather than arbitrary shell access.

**Stories:**
- `PR-UC01` [P1] Operator chains processors to enrich and filter metrics before shipping (PR-R01, PR-R02, PR-R03)
  - Given processors in config order, when a metric flows through, then each processor sees the output of the previous one
  - Given a filter with a drop action matching a metric name, when the metric arrives, then it is dropped before outputs
- `PR-UC02` [P2] Operator computes windowed statistics with aggregators (PR-R04, PR-R06, PR-R07)
  - Given a basicstats aggregator with a period, when metrics arrive, then count/sum/min/max metrics are emitted each period
  - Given post-aggregator processors configured, when aggregate metrics emit, then they pass through that second processor chain
- `PR-UC03` [P3] Operator customizes metric shape with rename and defaults (PR-R08, PR-R02)
  - Given a rename processor, when a metric passes, then its name and tag keys are rewritten

## outputs (OU) - Output delivery — per-output metric buffers, batch transactions, retry and partial-write semantics, serializers and per-output persisters.
- **RunningOutput**: plugin, buffer, batch_size, buffer_limit, flush_interval, flush_jitter, name_override, startup_error_behavior
- **MetricBuffer**: strategy, metrics, capacity
- **Transaction**: batch, accept, reject, keep
- **Serializer**: format, config
- **Persister**: output_id, state
- States RunningOutput: configured -> connecting -> flushing -> failed -> stopped
- States Transaction: open -> accepted | rejected | kept
- States MetricBuffer: accepting -> full | draining
- `OU-R01` Each output keeps its own buffer; metrics are added until the buffer reaches metric_batch_size, default 1000.
- `OU-R02` metric_buffer_limit defaults to 10000 metrics and must be at least twice the batch size; overflow drops incoming metrics with a warning.
- `OU-R03` buffer_strategy selects in-memory, disk spool or disk write-through buffering per output.
- `OU-R04` On each flush the output writes batches of up to batch_size inside a transaction; metrics added during a write are sent next cycle.
- `OU-R05` A failed write without partial error keeps the whole batch for the next flush; only one write is in flight per output.
- `OU-R06` A PartialWriteError lets the output plugin mark accepted and rejected metric indexes; accepted metrics leave the buffer, rejected ones retry.
- `OU-R07` Flush interval per output defaults to agent.flush_interval; flush_jitter adds random delay per output.
- `OU-R08` name_override, name_prefix and name_suffix rewrite metric names per output, and output filters select which metrics enter the buffer.
- `OU-R09` Serializers convert metrics to wire formats such as influx line protocol, prometheus, JSON, Graphite, CSV and msgpack.
- `OU-R10` startup_error_behavior controls connect failures: error aborts, retry tolerates retryable startup errors, ignore disables the output.
- `OU-R11` Outputs may register a persister that stores per-output state such as offsets across restarts.
- `OU-R12` Aggregating outputs collect metrics via Add and emit them as a batch on Push during flush instead of buffering each metric.

**Stories:**
- `OU-UC01` [P1] Operator ships metrics to a database in batches (OU-R01, OU-R04, OU-R09)
  - Given metrics flowing to an output, when the buffer reaches batch_size, then a batch is written without waiting for flush_interval
  - Given a serializer configured, when the batch writes, then metrics convert to the wire format
- `OU-UC02` [P1] Output endpoint is down and metrics survive until it recovers (OU-R05, OU-R06, OU-R11)
  - Given a write failure, when the next flush runs, then the kept batch retries
  - Given a partial write error, when indexes are marked, then only rejected metrics are resent
- `OU-UC03` [P2] Operator survives restarts without losing queued metrics (OU-R03, OU-R11)
  - Given disk buffer strategy, when the agent restarts, then buffered metrics are still delivered
- `OU-UC04` [P3] Operator isolates a broken output (OU-R10, OU-R08)
  - Given startup_error_behavior ignore, when connect fails at startup, then other outputs continue unaffected

## Non-functional
- `NF01` Output buffers default to a 10000-metric limit with 1000-metric batches; overflow drops metrics with a warning rather than blocking inputs.
- `NF02` A gather that exceeds its interval logs a warning and the next scheduled tick is skipped, so a stuck input cannot stack overlapping collections.
- `NF03` Metric timestamps are rounded to a precision derived from the collection interval, capped at one-second granularity by default.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream influxdata/telegraf at commit 4f2bf7dc023a80d16cc240d96666d60d490354f6 on branch master.
- `A02` Coverage is partial and focuses on the agent loop and plugin contracts shared by all plugins.
- `A03` Plugin-specific behavior is represented only through the generic input/output/processor contracts.

## Constraints
- **team**: Upstream open-source project; spec describes extracted upstream behavior, not a product being built
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['go', 'toml', 'in-memory-or-disk-buffer']
- **infra_forbidden**: ['python-runtime-required']

## Technical plan
- **language**: Go
- **config**: TOML with [[inputs]], [[processors]], [[aggregators]], [[outputs]] stanzas
- **plugin model**: input Gather() -> metric -> processors/aggregators -> output Write()
- **metric model**: name + tags + fields + timestamp + type
- **buffering**: in-memory or disk (inmem/ disk serializers) per output
- **secret stores**: env, vault, aws/gcp secret backends
- **deployment**: single static binary or container
- `D01` Stanza-based plugin pipeline: inputs emit metrics, processors transform, outputs persist
  - because: AG/IN/PR/OU rules define this exact flow; operators compose without code
  - rejected: Monolithic scrape config — cannot express per-plugin options
  - accepted_loss: Pipeline misconfiguration surfaces at runtime
  - revisit_when: Graph-based config becomes standard
- `D02` Per-output metric buffer with serializer + persister for restart durability
  - because: OU rules require surviving output downtime and restarts
  - rejected: Direct write with in-memory queue only — loses data on restart
  - accepted_loss: Disk buffer adds I/O and size management
  - revisit_when: Exactly-once delivery becomes required
- `D03` Secret references (${vault:...}) resolved via secret stores, never inline
  - because: AG rules keep credentials out of config files
  - rejected: Plaintext secrets in TOML — leaks via config management
  - accepted_loss: Secret store outage blocks plugin start
  - revisit_when: Secret store plugin ecosystem changes

## Data model
- **AgentConfig**: interval: number, flush_interval: number, flush_jitter: string, precision: number, hostname: number, quiet: string, round_interval: number
- **RunningInput**: plugin: string, interval: number, precision: number, state: string
- **RunningOutput**: batch_size: number, buffer: string, buffer_limit: number, flush_interval: number, flush_jitter: string, name_override: number, plugin: string, startup_error_behavior: string, state: string
- **Metric**: fields: json, measurement: number, name: number, tags: json, timestamp: timestamp, type: string
- **SecretStore**: provider: string, references: string
- **InputPlugin**: name: number, gather: string, parsers: string, service: string
- **Parser**: format: number, config: json, metric_name: number
- **Accumulator**: input: json, precision: number, errors: string
- **MetricBuffer**: strategy: string, metrics: number, capacity: number
- **Transaction**: batch: number, accept: string, reject: string, keep: string
- **Serializer**: format: number, config: json
- **Persister**: output_id: uuid, state: string
- **RunningProcessor**: name: number, order: string, config: json
- **RunningAggregator**: name: number, period: number, config: json
- **ProcessorFilter**: action: string, metric_pass: number, field_pass: string, tag_pass: string

## Contracts
- Contract `metric_collection` [event] ['inputs'] -> processors (IN-R01, IN-R04, IN-R06, AG-R03)
  - idempotency: na: metrics are samples; duplicates possible on retry
  - on_failure: input error logged, gather continues per IN rules
- Contract `metric_processing` [event] ['processors'] -> outputs (PR-R01, PR-R03, PR-R05, PR-R08)
  - idempotency: na: transforms are per-metric deterministic
  - on_failure: dropped metric logged; pipeline continues per PR rules
- Contract `metric_delivery` [event] ['agent', 'outputs'] -> time-series-databases -> message-brokers (OU-R01, OU-R03, OU-R05, OU-R08, AG-R08)
  - idempotency: batch transaction accept/reject/keep per OU rules
  - on_failure: buffered retry with backoff; overflow drops per policy
- Contract `config_load` [http] ['config-sources'] -> agent (AG-R01, AG-R04, AG-R06, AG-R10)
  - idempotency: config hash determines reload
  - on_failure: invalid config rejected before apply per AG rules
- Contract `secret_resolution` [http] ['secret-stores'] -> agent -> inputs -> outputs (AG-R11, AG-R12, AG-R13)
  - idempotency: na: read-only fetch

---
Gate status: OK
