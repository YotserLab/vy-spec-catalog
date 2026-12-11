# Spec (generated; do not edit)

**Vendor-neutral OpenTelemetry Collector that receives telemetry over open protocols, processes it through configurable pipelines and exports it to observability backends.**  (size L)

**Users:** operator: Engineer or SRE who writes collector configuration, chooses components and runs the service; platform_engineer: Team operating the collector fleet who manages config distribution, reloads and upgrades; component_developer: Developer building or configuring receiver, processor, exporter, connector or extension components

**Scope:** Pipeline model per signal with receivers; ordered processors and exporters; graph validation and cycle detection; connector routing between pipelines; component capabilities and stability levels; confmap multi-source resolution with provider references and converters; service lifecycle with extensions; partial reload and graceful shutdown; internal telemetry

**Out of scope:** Individual receiver/processor/exporter implementations and their protocols beyond the component contract; pdata data model internals; distribution packaging and installer binaries; WASM receiver sandboxing details; upstream contrib components repository

## pipelines (PIPE) - Declarative telemetry pipelines that connect receivers through processors to exporters per signal, with graph validation, cycle detection, fan-out cloning and connector routing.
- **PipelineConfig**: signal, name, receivers, processors, exporters
- **Pipeline**: id, receiver_nodes, processor_chain, exporter_nodes
- **ConnectorUsage**: connector_id, exporter_pipelines, receiver_pipelines
- States PipelineConfig: declared -> validated -> built -> running | failed
- States Pipeline: stopped -> starting -> running -> draining -> stopped
- `PIPE-R01` Each pipeline is identified by a signal (traces, metrics, logs or profiles) plus an optional name, and pipelines of different signals never share data.
- `PIPE-R02` A pipeline must declare at least one receiver and at least one exporter; pipelines without either are rejected at validation.
- `PIPE-R03` Receivers feed data into a virtual capabilities node, processors form an ordered chain, and a fan-out node always sits before exporters even with a single exporter.
- `PIPE-R04` Processors execute in the exact order listed in the pipeline configuration.
- `PIPE-R05` When several exporters receive the same data, the fan-out clones the telemetry for each consumer that declares it mutates data, and reuses the original for read-only consumers.
- `PIPE-R06` A pipeline's aggregate MutatesData capability is true only when every consumer in the chain mutates data; receivers use it to decide whether incoming data must be cloned.
- `PIPE-R07` The service builds a directed graph of all component nodes and rejects configurations containing cycles.
- `PIPE-R08` A connector used as an exporter in one pipeline must also be used as a receiver in a pipeline of a signal pair the connector supports, and vice versa, or startup fails.
- `PIPE-R09` Each supported signal pair of a connector creates routing edges so data exported by one pipeline is received by the other.
- `PIPE-R10` Named pipelines of the same signal keep separate processor and exporter chains; receivers are shared only when the same component instance is referenced.
- `PIPE-R11` A batch processor combined with an exporter that has internal batching enabled is allowed but logs a double-batching warning.
- `PIPE-R12` A pipeline ID whose signal is not one of the known signals is rejected when the configuration is unmarshaled.

**Stories:**
- `PIPE-UC01` [P1] Operator routes traces from an OTLP receiver to two exporters (PIPE-R02, PIPE-R03, PIPE-R05)
  - Given a traces pipeline with one receiver, one processor and two exporters, when telemetry arrives, then both exporters receive it
  - Given one exporter mutates data, when fan-out runs, then it receives a clone while the other gets the original
- `PIPE-UC02` [P1] Operator orders processors for filtering then batching (PIPE-R04)
  - Given processors listed as filter then batch, when a batch arrives, then filtering runs before batching
- `PIPE-UC03` [P1] Connector bridges metrics pipeline to logs pipeline (PIPE-R08, PIPE-R09)
  - Given a connector exported by the metrics pipeline and received by the logs pipeline, when metrics flow, then the connector emits corresponding logs
  - Given a connector used only as exporter with no supported receiver pipeline, when the service starts, then startup fails with a validation error
- `PIPE-UC04` [P2] Configuration with a processor cycle is rejected (PIPE-R07)
  - Given connectors forming a loop between pipelines, when the graph is built, then startup fails reporting the cycle
- `PIPE-UC05` [P3] Multiple named pipelines of the same signal run independently (PIPE-R10)
  - Given traces/otlp and traces/internal pipelines, when data enters each, then each applies only its own processor chain

## components (COMP) - Pluggable component model where factories create receivers, processors, exporters, connectors and extensions per signal, with declared capabilities, stability levels, health reporting and lifecycle.
- **ComponentConfig**: type, name, settings
- **Component**: id, kind, stability, capabilities, health
- **Consumer**: signal, next, mutates_data
- **FeatureGate**: id, stage, enabled
- States Component: configured -> created -> started -> running -> shutdown | failed
- `COMP-R01` Components are identified by type and optional name; the same type can be instantiated multiple times under different names in one service.
- `COMP-R02` Every component is created by a factory that receives its typed configuration and telemetry settings, and creation happens in reverse topological order so consumers exist before producers.
- `COMP-R03` A receiver produces telemetry for one or more signals and pushes it to the next consumer; a processor consumes and emits the same signal; an exporter consumes and ships it externally.
- `COMP-R04` A connector is a component that acts as both exporter and receiver, translating telemetry between pipelines and signals it supports.
- `COMP-R05` Extensions provide service-level capabilities such as health checks, observability and configuration providers and are not part of the data path.
- `COMP-R06` Each processor declares whether it mutates the telemetry it consumes; the default capability is mutable unless the factory overrides it.
- `COMP-R07` Components declare a stability level from unmaintained through deprecated, development, alpha, beta to stable, used to signal production readiness.
- `COMP-R08` Experimental behaviors are gated behind named feature gates that must be explicitly enabled, keeping defaults stable.
- `COMP-R09` Components can report health status through the shared status reporter, which extensions such as health checks consume.
- `COMP-R10` On shutdown, pipelines stop first so in-flight data drains, then extensions stop, then telemetry providers shut down.
- `COMP-R11` A component whose factory is not registered for its configured type causes service startup to fail with an unknown-component error.
- `COMP-R12` The profiles signal is available only when its alpha feature gate is enabled; otherwise configuring a profiles pipeline is rejected.

**Stories:**
- `COMP-UC01` [P1] Operator instantiates two named instances of the same exporter type (COMP-R01, COMP-R02)
  - Given exporter type otlphttp named jaeger and tempo, when pipelines reference each, then two independent exporters are created
- `COMP-UC02` [P1] Read-only processor avoids unnecessary cloning (COMP-R06)
  - Given a processor declaring MutatesData false, when fan-out delivers data, then downstream consumers share the original without cloning
- `COMP-UC03` [P2] Operator checks component health via extension (COMP-R09, COMP-R10)
  - Given a receiver reporting unhealthy, when the health check extension is queried, then it reflects the unhealthy status
- `COMP-UC04` [P2] Alpha signal gated behind feature gate (COMP-R08, COMP-R12)
  - Given a profiles pipeline configured without the feature gate, when the service validates, then startup fails
  - Given the gate enabled, when the same config loads, then the profiles pipeline runs
- `COMP-UC05` [P3] Shutdown drains data before extensions stop (COMP-R10)
  - Given exporters mid-batch, when shutdown begins, then pipelines stop first and extensions stop last

## configuration (CONF) - Configuration resolution that merges multiple provider-backed sources in order, expands provider and environment references, applies converters and validates the resulting component configuration.
- **ConfigSource**: uri, scheme, provider
- **ResolvedConfig**: merged_map, expanded_values, component_configs
- **ProviderReference**: syntax, scheme, key
- **Converter**: name, order
- States ConfigSource: declared -> retrieved -> merged -> expanded -> converted -> validated
- States ResolvedConfig: raw -> merged -> expanded -> validated | failed
- `CONF-R01` Configuration is resolved from one or more URIs, each parsed as scheme plus opaque location; a URI without scheme defaults to the file provider.
- `CONF-R02` Every configured scheme must map to a registered provider factory, and provider schemes must be unique, or resolver creation fails.
- `CONF-R03` All sources are retrieved and merged in the order the URIs are declared, with later sources taking precedence on conflicting keys.
- `CONF-R04` String values containing ${scheme:...} references are expanded recursively through the matching provider before the configuration is unmarshaled.
- `CONF-R05` References without an explicit scheme use the configured default scheme, which is expected to be env for environment-variable substitution.
- `CONF-R06` A doubled dollar sign $$ escapes to a literal $ so values can contain the reference syntax without expansion.
- `CONF-R07` The merged pre-expansion configuration is retained separately so callers can inspect unresolved provider references.
- `CONF-R08` Converters run after retrieval and expansion, in their configured order, mutating the merged map before unmarshaling.
- `CONF-R09` Providers may watch their source and emit change events; each event triggers a re-resolve and, when supported, a partial or full collector reload.
- `CONF-R10` After resolution, the configuration is unmarshaled into typed component configs and each component's own validation runs before the service builds the graph.
- `CONF-R11` A retrieval or expansion failure aborts resolution with an error naming the failing source or reference.
- `CONF-R12` CLI flags and the telemetry settings are applied outside the confmap resolution and cannot be overridden by configuration files.

**Stories:**
- `CONF-UC01` [P1] Operator layers file and environment configuration (CONF-R03, CONF-R04, CONF-R05)
  - Given --config file.yaml plus an env provider default scheme, when a value reads ${env:PASSWORD}, then it resolves from the environment
  - Given the same key in two sources, when resolved, then the later URI wins
- `CONF-UC02` [P1] Secret referenced instead of inlined (CONF-R04, CONF-R06)
  - Given a config value ${vault:secret/key}, when resolved, then the vault provider supplies the real value and the file keeps only the reference
  - Given a literal $$ in a value, when expanded, then it becomes a single $
- `CONF-UC03` [P2] Remote config change triggers reload (CONF-R09)
  - Given an http provider watching a remote YAML, when the file changes, then the resolver emits an event and the service reloads
- `CONF-UC04` [P2] Invalid component config rejected before startup (CONF-R10, CONF-R11)
  - Given a pipeline missing exporters, when the config unmarshals and validates, then startup fails before any component starts

## lifecycle (LIFE) - Service lifecycle that starts telemetry and extensions before pipelines, supports partial reload of changed receivers and processors, and shuts down in reverse order.
- **Service**: build_info, config, telemetry, extensions, pipelines
- **ReloadRequest**: changed_receivers, changed_processors, new_configs, pipeline_configs
- States Service: created -> starting -> running -> reloading -> running | shutting_down -> stopped
- `LIFE-R01` Startup order is fixed: telemetry is created first, then all extensions start, then pipelines start, then extensions are notified that the pipeline is ready.
- `LIFE-R02` Extensions receive the resolved configuration snapshot before pipelines start, so they can prepare resources the data path depends on.
- `LIFE-R03` Shutdown runs in reverse dependency order: pipelines stop first to drain in-flight telemetry, then extensions stop, then telemetry providers shut down.
- `LIFE-R04` A config change detected by a watched provider triggers a reload; receivers and processors whose config actually changed are restarted while unchanged components keep running.
- `LIFE-R05` Partial reload applies only when the feature gates for it are enabled; otherwise any config change requires a full service restart.
- `LIFE-R06` A reload that would change exporters, connectors, pipelines topology or extension config falls back to a full reload rather than a partial one.
- `LIFE-R07` If startup fails at any stage, shutdown is invoked to leave no component running.
- `LIFE-R08` The service exposes its own telemetry (logs, metrics, traces) configured independently of the data pipelines, so observability does not depend on user exporters.
- `LIFE-R09` Graceful shutdown gives running components a context deadline to finish in-flight work before forced termination.
- `LIFE-R10` On Windows the service can run as a service host; on other platforms it runs as a plain process — lifecycle semantics are unchanged.

**Stories:**
- `LIFE-UC01` [P1] Service boots and processes telemetry (LIFE-R01, LIFE-R02)
  - Given a valid config, when the service starts, then extensions start before pipelines and receivers begin producing after the ready notification
- `LIFE-UC02` [P1] Operator edits one receiver's config remotely (LIFE-R04, LIFE-R05)
  - Given partial reload gates enabled and a watched config change touching one receiver, when reload runs, then only that receiver restarts
  - Given the same change with gates disabled, when reload runs, then a full restart is required
- `LIFE-UC03` [P2] Graceful shutdown drains pipelines (LIFE-R03, LIFE-R09)
  - Given exporters mid-batch, when SIGTERM arrives, then pipelines stop and drain before extensions and telemetry shut down
- `LIFE-UC04` [P3] Internal telemetry independent of pipelines (LIFE-R08)
  - Given all user exporters failing, when the service runs, then its own metrics and logs still report health

## Non-functional
- `NF01` The service must start with at least one pipeline unless an explicit feature gate disables the requirement, and every pipeline needs at least one receiver and one exporter.
- `NF02` Data cloned for mutating consumers is copied per consumer; read-only consumers share the original payload to bound memory use.
- `NF03` Configuration resolution merges all declared sources in order and expands provider references before any component is created, so secrets never need to be inlined.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream open-telemetry/opentelemetry-collector at commit 4dccf43b584079dac758d402948213a91d34bb04 on branch main.
- `A02` Coverage targets the core service, confmap and component framework; contrib components live in a separate repository.
- `A03` Authentication of receiver endpoints (TLS, bearer tokens) is component-specific and out of the extracted contract.

## Constraints
- **team**: single upstream open-source project; spec describes existing behavior, not a planned build
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['local files', 'env vars', 'http(s) endpoints', 'vault and other confmap providers', 'grpc/http servers']
- **infra_forbidden**: ['managed control plane', 'mandatory external database', 'per-tenant isolation']

## Technical plan
- **language**: Go
- **config resolution**: confmap providers merged in order (file, env, vault, remote secret providers)
- **data model**: pdata (ptrace/plog/pmetric) telemetry structs
- **pipeline runtime**: receivers -> processors -> exporters with connector fan-out
- **service graph**: service telemetry + extensions (healthcheck, zpages) + pipelines
- **distribution**: single static binary, contrib/core distributions
- `D01` Pipeline graph connects components by named references declared in YAML
  - because: Operators need declarative routing per signal (PIPE rules) without code changes
  - rejected: Hard-coded receiver-to-exporter wiring — cannot express fan-out/fan-in
  - accepted_loss: Config errors surface only at graph build time
  - revisit_when: Dynamic pipeline mutation becomes a requirement
- `D02` Confmap provider chain resolves ${} references and secrets before graph build
  - because: Secrets must never be inlined in config (CONF rules); providers merge in precedence order
  - rejected: Single config file with env substitution only — no remote secret stores
  - accepted_loss: Provider failures block startup until fallback resolution
  - revisit_when: Provider ecosystem stabilizes on a different merge model
- `D03` In-memory pdata batches with bounded queues per consumer
  - because: Backpressure must propagate from slow exporters to receivers without unbounded memory (COMP/PIPE rules)
  - rejected: Disk-spooled queues — violates constraints.infra_allowed minimalism and adds fsync latency
  - accepted_loss: Crash loses in-flight batches
  - revisit_when: Durability requirements appear for telemetry ingest

## Data model
- **ComponentConfig**: type: string, name: number, settings: json
- **Component**: id: uuid, kind: string, stability: string, capabilities: string, health: string
- **Consumer**: signal: string, next: string, mutates_data: bool
- **FeatureGate**: id: uuid, stage: string, enabled: bool
- **ConfigSource**: uri: string, scheme: number, provider: string
- **ResolvedConfig**: merged_map: json, expanded_values: string, component_configs: number
- **ProviderReference**: syntax: string, scheme: number, key: string
- **Converter**: name: number, order: string
- **Service**: build_info: string, config: json, telemetry: number, extensions: string, pipelines: string
- **ReloadRequest**: changed_receivers: string, changed_processors: string, new_configs: string, pipeline_configs: string
- **PipelineConfig**: signal: string, name: number, receivers: string, processors: string, exporters: number
- **Pipeline**: id: uuid, receiver_nodes: string, processor_chain: string, exporter_nodes: number
- **ConnectorUsage**: connector_id: uuid, exporter_pipelines: number, receiver_pipelines: string

## Contracts
- Contract `telemetry_ingest` [http] ['otel-sdk', 'otel-receivers-protocols'] -> pipelines (PIPE-R01, PIPE-R02, PIPE-R05)
  - idempotency: na: telemetry is append-only, dedup not guaranteed
- Contract `config_load` [http] ['confmap-providers'] -> configuration (CONF-R01, CONF-R02, CONF-R03, CONF-R05)
  - idempotency: resolved config is deterministic per provider set
- Contract `config_reload` [job] ['configuration'] -> lifecycle -> pipelines (LIFE-R02, LIFE-R04, LIFE-R07, CONF-R09)
  - idempotency: reload diff computed on resolved config hash
  - on_failure: keep running old graph, log error, retry on next watch event per LIFE rules
- Contract `component_health` [screen] ['components', 'lifecycle'] -> collector-operators (COMP-R09, LIFE-R09, LIFE-R10)

---
Gate status: OK
