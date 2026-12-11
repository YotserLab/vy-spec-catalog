# Spec (generated; do not edit)

**Endpoint telemetry agent exposing the OS as SQL-queryable virtual tables, running scheduled and distributed queries and shipping results to log destinations.**  (size L)

**Users:** administrator: Osquery operator managing osquery.conf flags, packs, TLS endpoints, extensions and logger plugins on the endpoint; analyst: Consumer of query results, event logs and carves through osqueryi, filesystem logs or forwarded destinations; fleet_manager: Remote orchestration service that publishes distributed queries and collects results over the agent's TLS endpoints

**Scope:** SQL catalog of virtual tables backed by plugins, with declared columns, types, constraints and platform restrictions; ad-hoc, scheduled and startup-priority query execution with splayed intervals, snapshot and differential results, and result logging; discovery packs: named query sets with interval, platform, version, shard and discovery-query gating; distributed query channel over TLS: enroll returning a node_key, read endpoint delivering requests, write endpoint accepting results, denylist and size guards; event monitoring: subscribers for file, process and other endpoint events with subscription windows, event-backed tables, carves and YARA scans; operations: config flags, logger plugins (filesystem, tls, kafka, kinesis, syslog, windows event log, stdout), thrift extensions, TLS certificates and worker resource limits

**Out of scope:** implementations of individual virtual tables beyond the plugin and spec contract they expose; the server side of distributed endpoints and fleet management consoles; third-party extension internals and community table packs; platform event backends (auditd, ETW, FSEvents) beyond the subscriber contract; osqueryi shell UX details and result formatting

## catalog (CAT) - SQL virtual table catalog: table plugins producing typed rows, spec declarations of columns and constraints, platform gating, caching and extension-provided tables.
- **VirtualTable**: name, columns, plugin, platform, indexes, requires, cache_interval
- **QueryResult**: columns, rows, status, message
- `CAT-R01` Every queryable entity is a virtual table backed by a TablePlugin that generates rows conforming to its declared columns.
- `CAT-R02` Table specs declare each column with a name and type such as text, integer, bigint, double, blob or time variants.
- `CAT-R03` Specs may declare constraints including requires, indexes and attach hints that guide query planning and eager loading.
- `CAT-R04` Tables can declare platform restrictions so they are only registered on supported operating systems.
- `CAT-R05` The SQL engine is SQLite; virtual tables are attached so SELECT with WHERE, JOIN, GROUP BY and ORDER BY works across them.
- `CAT-R06` The osquery_schedule table exposes the active schedule with query name, interval, splayed interval, run counts and denials.
- `CAT-R07` Table plugins may cache generated rows for an interval so repeated queries avoid rescanning the system.
- `CAT-R08` Extensions contribute additional virtual tables through the thrift ExtensionManager service.
- `CAT-R09` Time columns serialize values as epoch or formatted timestamps according to the declared column type.
- `CAT-R10` Event-backed tables serve rows materialized from subscribed events rather than live system scans.

**Stories:**
- `CAT-UC01` [P1] Analyst queries endpoint information through SQL (CAT-R01, CAT-R05, CAT-R02)
  - Given the os_version table registered, when SELECT * FROM os_version runs, then typed rows describing the OS are returned
  - Given users and logged_in_users tables, when joined on username, then only currently logged in users match
- `CAT-UC02` [P1] Queries respect platform availability (CAT-R04)
  - Given a darwin-only table on a linux host, when queried, then the table is absent or reports unsupported platform
- `CAT-UC03` [P2] Extension provides custom telemetry tables (CAT-R08, CAT-R01)
  - Given a loaded extension advertising tables, when its table is queried via SQL, then rows are served through the extension thrift interface
- `CAT-UC04` [P3] Analyst inspects the running schedule as data (CAT-R06)
  - Given scheduled queries configured, when SELECT on osquery_schedule runs, then name, interval and execution counters are listed

## queries (QUE) - Query execution: ad-hoc SQL, scheduled queries with splayed intervals and startup priority, snapshot versus differential results, performance monitoring and logger routing.
- **ScheduledQuery**: name, query, interval, splayed_interval, snapshot, logger, startup_priority
- **QueryRun**: request_id, name, rows, columns, status, message
- `QUE-R01` Ad-hoc queries submitted through osqueryi or extensions execute immediately against the SQL engine and return typed rows.
- `QUE-R02` Scheduled queries run on their splayed interval, and queries flagged startup_priority execute once at startup ahead of steady-state scheduling.
- `QUE-R03` Each interval is splayed by schedule_splay_percent and the resulting splay is cached per query name and interval in the database.
- `QUE-R04` A snapshot query emits its full result set every run, while a differential query emits only rows added since the previous run using per-query state.
- `QUE-R05` Query results are routed to configured logger plugins using the query name as the log key.
- `QUE-R06` Query execution duration and resource usage are monitored so slow or heavy queries appear in performance statistics.
- `QUE-R07` Distributed query results are written back through the distributed plugin and kept for retry when the write fails.
- `QUE-R08` Result size is bounded by configuration so oversized result sets cannot exhaust worker memory.
- `QUE-R09` A failing query records its status and error message in the result instead of aborting the scheduler.
- `QUE-R10` The scheduler measures loop step duration and pauses or accumulates drift so query cadence tracks wall-clock intervals.

**Stories:**
- `QUE-UC01` [P1] Scheduled pack query logs results on its interval (QUE-R02, QUE-R03, QUE-R05)
  - Given a scheduled query with interval 3600, when the splayed interval elapses, then results are written to the configured logger
  - Given a startup_priority query, when the daemon starts, then it runs once before steady-state scheduling
- `QUE-UC02` [P1] Differential queries emit only changes (QUE-R04)
  - Given a non-snapshot scheduled query, when a run produces no new rows, then an empty differential is emitted instead of the full set
  - Given snapshot true, when the query runs, then the complete result set is emitted every time
- `QUE-UC03` [P2] Distributed query executes and reports back (QUE-R07, QUE-R09)
  - Given a distributed request with id and query, when executed, then a result carrying the request id, columns, rows and status is queued for write-back
  - Given a query that fails, when it completes, then the result records the error status and message
- `QUE-UC04` [P3] Operator inspects query performance (QUE-R06, QUE-R08)
  - Given executed queries, when performance stats are queried, then per-query durations and wall-time metrics are available

## packs (PCK) - Discovery packs: named sets of scheduled queries loaded from config sources, gated by platform, minimum version, shard and discovery queries.
- **Pack**: name, source, platform, version, shard, discovery_queries, schedule
- **PackQuery**: name, query, interval, snapshot, value, description, version, logger
- `PCK-R01` A pack is a named set of scheduled queries loaded from config files through the packs config source.
- `PCK-R02` Each pack query declares query text, interval in seconds and optional snapshot, value, description, version and logger fields.
- `PCK-R03` A pack-level platform string restricts the whole pack to compatible operating systems.
- `PCK-R04` A version field declares the minimum osquery version required for the pack or query.
- `PCK-R05` A shard field restricts pack execution to hosts matching the configured shard.
- `PCK-R06` Discovery queries let a pack run a probe query first; the pack schedules its queries only when discovery returns the expected result.
- `PCK-R07` Pack queries enter the schedule under generated names so they cannot collide with operator-defined schedules.
- `PCK-R08` Pack intervals use the same splay mechanism as regular schedules, cached per name and interval.
- `PCK-R09` The pack source name records which config file or path provided the pack for traceability.
- `PCK-R10` Shipped example packs under packs/ demonstrate platform-specific investigation query sets.

**Stories:**
- `PCK-UC01` [P1] Pack of investigation queries is scheduled on matching hosts (PCK-R01, PCK-R02, PCK-R07, PCK-R08)
  - Given a pack file with queries declaring intervals, when config loads, then each query appears in the schedule under a pack-generated name with splayed interval
- `PCK-UC02` [P1] Platform-incompatible pack is skipped (PCK-R03, PCK-R04)
  - Given a pack restricted to darwin on a linux host, when packs load, then its queries are not scheduled
  - Given a pack requiring a newer osquery version, when the version check fails, then the pack is skipped
- `PCK-UC03` [P2] Discovery query gates pack activation (PCK-R06)
  - Given a pack with a discovery query, when the probe returns no rows, then the pack's queries are not scheduled on that host
- `PCK-UC04` [P3] Shard-restricted pack runs only on assigned hosts (PCK-R05)
  - Given a pack with a shard requirement, when the host shard does not match, then the pack stays inactive

## distributed (DIS) - Distributed query channel over TLS: enrollment returning a node_key, read endpoint delivering query requests, write endpoint accepting results, denylist and retry guards.
- **DistributedRequest**: id, query, node_key
- **DistributedResult**: request_id, columns, rows, status, message
- **Enrollment**: node_key, certificates
- States Enrollment: pending -> enrolled
- `DIS-R01` Enrollment exchanges the host identity for a node_key persisted in the database and used to authenticate subsequent distributed traffic.
- `DIS-R02` The read endpoint is polled for pending distributed queries; each request carries an id and the SQL query text.
- `DIS-R03` Executed distributed queries produce results keyed by request id with columns, rows, status and message.
- `DIS-R04` Results are posted to the write endpoint as JSON; the response body is ignored and the queue clears only on success.
- `DIS-R05` Failed writes keep results for retry with the next flush, and results larger than distributed_results_max_bytes are dropped to bound memory.
- `DIS-R06` Distributed requests are retried up to distributed_tls_max_attempts per endpoint call.
- `DIS-R07` A denylist blocks repeated failing or abusive queries for distributed_denylist_duration seconds (default 1 day).
- `DIS-R08` disable_distributed defaults to true, so the distributed channel is off unless explicitly enabled.
- `DIS-R09` Distributed query names currently executing are tracked so concurrent identical queries are not run twice.
- `DIS-R10` TLS endpoints and enrollment require certificates configured through the tls plugin flags.

**Stories:**
- `DIS-UC01` [P1] Fleet service pushes a query and collects results (DIS-R01, DIS-R02, DIS-R03, DIS-R04)
  - Given an enrolled node and enabled distributed plugin, when the read endpoint returns a request, then the query executes and the result posts to the write endpoint keyed by request id
- `DIS-UC02` [P1] Write endpoint failure retries results later (DIS-R04, DIS-R05, DIS-R06)
  - Given results queued for write, when the write call fails within max attempts, then results remain queued and are retried on the next flush
  - Given a result exceeding distributed_results_max_bytes, when the write fails, then the batch is dropped with a warning
- `DIS-UC03` [P2] Abusive query is denylisted (DIS-R07, DIS-R09)
  - Given a query marked as running or denylisted, when the same query arrives again within the denylist duration, then it is refused with a denylisted status result
- `DIS-UC04` [P3] Operator enables distributed mode explicitly (DIS-R08, DIS-R10)
  - Given default flags, when the daemon runs, then no distributed polling occurs until disable_distributed is set false and TLS endpoints are configured

## events (EVT) - Endpoint event monitoring: subscribers capturing file, process and other system events into event-backed tables, with subscription windows, batch limits, expiry and carves/YARA integration.
- **EventSubscription**: subscriber, event_type, window, max, expiry
- **ObservedEvent**: event_type, time, publisher, data
- **Carve**: request_id, path, size, session_id
- `EVT-R01` EventPublisher plugins emit typed events (file, process, socket and others) and EventSubscriber plugins buffer them for event-backed tables.
- `EVT-R02` Each subscription declares an event type, a time window and a maximum batch count controlling how much history is retained.
- `EVT-R03` Events carry publisher, event time and a data map of attributes; event time may be overridden per event.
- `EVT-R04` Buffered events expire after a configurable timeout so stale data does not accumulate.
- `EVT-R05` Event-backed tables such as file and process event views expose buffered events through the same SQL interface.
- `EVT-R06` File Integrity Monitoring style tables diff observed paths so only created, modified, deleted or attributes_changed events surface.
- `EVT-R07` Carves extract file contents matching configured criteria into sessions retrievable by request id.
- `EVT-R08` YARA scans can run over carved or observed files and report matches through dedicated tables.
- `EVT-R09` Platform-specific event backends (auditd on linux, ETW on windows, FSEvents on darwin) feed the same subscriber contract.
- `EVT-R10` Subscriber plugins declare supported event types at setup so unsupported subscriptions are rejected early.

**Stories:**
- `EVT-UC01` [P1] File change events are queryable via SQL (EVT-R01, EVT-R02, EVT-R05, EVT-R06)
  - Given the file_events subscriber enabled, when a watched file changes, then a file event row with action attributes_changed appears in the event table
- `EVT-UC02` [P1] Process execution events feed investigation queries (EVT-R01, EVT-R03, EVT-R05)
  - Given process_events subscription, when a process starts, then an event row carries pid, path, cmdline and parent data queryable via SQL
- `EVT-UC03` [P2] Analyst carves a suspicious file for offline analysis (EVT-R07, EVT-R08)
  - Given a carve request for a path, when carving completes, then the session id allows retrieving the file content block
- `EVT-UC04` [P3] Old buffered events are expired automatically (EVT-R04)
  - Given events older than the expiry timeout, when the subscriber buffer is read, then expired entries are gone

## operations (OPS) - Daemon operations: flag-based configuration, logger plugins shipping results to destinations, thrift extensions, TLS certificate setup and worker resource limits.
- **Configuration**: flags, config_file, packs_paths, logger_plugin, distributed_plugin
- **LoggerDestination**: kind, path_or_endpoint, status
- **Extension**: name, uuid, version, tables, status
- `OPS-R01` osqueryd is configured through command-line flags and osquery.conf files where later values override earlier ones.
- `OPS-R02` Logger plugins ship query results and events to destinations; shipped kinds include filesystem, tls, kafka, kinesis firehose, syslog, windows event log, stdout and buffered variants.
- `OPS-R03` The filesystem logger writes per-query log files under a configured results directory with size-based rotation.
- `OPS-R04` The tls logger forwards logs to a remote TLS endpoint using the configured certificates.
- `OPS-R05` Extensions are external processes speaking the thrift ExtensionManager protocol to register tables, logger and distributed plugins.
- `OPS-R06` Extension lifecycle is tracked with UUID and version so duplicate or stale extensions are rejected.
- `OPS-R07` TLS configuration supplies certificate authority, client certificate and key paths used by enroll, distributed and logger transports.
- `OPS-R08` Worker processes execute queries in isolation; worker memory and restart limits bound resource usage.
- `OPS-R09` Config decorators such as schedule reload and log flush run periodically inside the scheduler loop.
- `OPS-R10` Watchdog and health mechanisms restart hung workers so a stuck query cannot stall the daemon.

**Stories:**
- `OPS-UC01` [P1] Operator configures results logging to filesystem (OPS-R01, OPS-R02, OPS-R03)
  - Given logger_plugin filesystem and a results path, when scheduled queries run, then per-query result files are written and rotated by size
- `OPS-UC02` [P1] Operator loads a custom extension (OPS-R05, OPS-R06)
  - Given an extension binary path in config, when osqueryd starts, then the extension registers and its tables become queryable
- `OPS-UC03` [P2] Operator forwards logs over TLS (OPS-R04, OPS-R07)
  - Given tls logger and certificate paths configured, when results are logged, then they are posted to the remote endpoint over mutual TLS
- `OPS-UC04` [P3] Daemon recovers from a hung query worker (OPS-R08, OPS-R10)
  - Given a worker exceeding its limits, when the watchdog detects it, then the worker is restarted and the query marked failed

## Non-functional
- `NF01` Queries execute in worker processes isolated from the main daemon and return results through IPC.
- `NF02` Scheduled intervals are splayed by schedule_splay_percent and the splay value is cached per query name and interval in the database.
- `NF03` Distributed results are retried on write failure up to distributed_tls_max_attempts and capped by distributed_results_max_bytes.
- `NF04` TLS endpoints and log forwarding require certificates and keys configured through the tls config plugin.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream osquery/osquery at commit 257740350592e9ff6943573410761c84e0027e70 on branch master.
- `A02` Coverage is partial; the table catalog is described through the plugin and spec contract, not per-table.
- `A03` The distributed channel is described from the agent side; the remote endpoints' implementation is out of scope.

## Constraints
- **team**: na: upstream open-source project (Facebook/Meta lineage) with no fixed delivery team
- **deadline**: na: rolling upstream release cadence
- **budget_monthly**: na: open-source agent; fleet infrastructure cost borne by the operator
- **infra_allowed**: ['systemd or launchd service on Linux/macOS/Windows endpoints', 'local SQLite database for query results, packs and event state', 'TLS endpoints (read/write/distributed) on configurable host and port', 'logger plugins: filesystem, tls, kafka, kinesis, syslog, windows event log, stdout', 'thrift extension binaries loaded at runtime']
- **infra_forbidden**: ['mandatory fleet management server dependency', 'cloud-only agent', 'GUI requirement']

## Technical plan
- **agent**: C++ daemon osqueryd plus osqueryi shell; queries run in isolated worker processes
- **storage**: local SQLite database for query results, scheduled queries, packs and event state
- **config**: Thrift-serialized osquery.conf flags, packs paths and TLS certificates
- **extensions**: Thrift .osquery_extension binaries registered at runtime
- **transport**: TLS endpoints for distributed read/write; logger plugins ship results
- **events**: platform subscribers (auditd, ETW, FSEvents, BSM) feeding event-backed tables
- `D01` Virtual-table SQL abstraction over platform plugins
  - because: one uniform query interface across heterogeneous OS telemetry sources
  - rejected: per-subsystem bespoke APIs
  - accepted_loss: tables constrained to what plugins can expose; schema is fixed at registration
  - revisit_when: a data source cannot be expressed as a virtual table
- `D02` Queries execute in forked worker processes isolated from the daemon
  - because: NF01 isolates crashes and resource use of arbitrary SQL from the agent core
  - rejected: in-process query execution
  - accepted_loss: IPC overhead per query and higher memory footprint
  - revisit_when: worker startup cost dominates short query latency
- `D03` Distributed channel over TLS with node_key enrollment, size caps and retries
  - because: NF03/NF04 define retry, byte caps and certificate requirements for the fleet channel
  - rejected: plaintext HTTP polling or unsigned requests
  - accepted_loss: fleet operators must provision certificates per endpoint
  - revisit_when: mTLS certificate management becomes operationally burdensome
- `D04` Logger plugin architecture for result shipping (filesystem, tls, kafka, kinesis, syslog)
  - because: operators choose destinations without changing the agent core; constraints.infra_allowed lists these logger plugins as permitted transports
  - rejected: hardcoded kafka-only or filesystem-only shipping
  - accepted_loss: each destination needs a plugin implementing the logger contract
  - revisit_when: a destination cannot be expressed as a logger plugin
- `D05` Packs as declarative YAML/JSON query sets with shard and discovery-query gating
  - because: fleet-wide rollout is controlled by version, platform and shard fields
  - rejected: imperative per-endpoint query installation
  - accepted_loss: limited expressiveness for conditional logic inside a pack
  - revisit_when: pack expressiveness blocks a real use case

## Data model
- **VirtualTable**: name, columns, plugin, platform, indexes, requires, cache_interval
- **QueryResult**: columns, rows, status, message
- **ScheduledQuery**: name, query, interval, splayed_interval, snapshot, logger, startup_priority
  - name -> QueryRun (one-to-many)
- **QueryRun**: request_id, name, rows, columns, status, message
- **Pack**: name, source, platform, version, shard, discovery_queries, schedule
  - name -> PackQuery (one-to-many)
- **PackQuery**: name, query, interval, snapshot, value, description, version, logger
- **DistributedRequest**: id, query, node_key
  - request_id -> DistributedResult (one-to-many)
  - node_key -> Enrollment (many-to-one)
  - id -> Carve (one-to-many)
- **DistributedResult**: request_id, columns, rows, status, message
- **Enrollment**: node_key, certificates
- **EventSubscription**: subscriber, event_type, window, max, expiry
  - event_type -> ObservedEvent (one-to-many)
- **ObservedEvent**: event_type, time, publisher, data
- **Carve**: request_id, path, size, session_id
- **Configuration**: flags, config_file, packs_paths, logger_plugin, distributed_plugin
- **LoggerDestination**: kind, path_or_endpoint, status
- **Extension**: name, uuid, version, tables, status

## Contracts
- Contract `distributed_read` [http] Fleet management server -> distributed (DIS-R01, DIS-R03)
  - idempotency: read-only request stream; re-reads deliver the same pending requests
- Contract `distributed_write` [http] distributed -> Fleet management server (DIS-R05, DIS-R07)
  - idempotency: results retried up to distributed_tls_max_attempts and capped by distributed_results_max_bytes
- Contract `scheduled_query_runs` [job] queries -> operations (QUE-R02, QUE-R05, OPS-R04)
  - idempotency: splayed intervals cached per query name and interval; snapshot vs differential mode fixed per query
  - on_failure: failed runs logged with status and message; next interval retries
- Contract `event_pipeline` [event] events -> catalog (EVT-R02, EVT-R05, CAT-R04)
  - idempotency: subscription windows and max bounds deduplicate observed events
  - on_failure: subscriber expiry drops the subscription; events remain available to other subscribers
- Contract `log_shipping` [queue] operations -> Kafka cluster -> AWS Kinesis -> Syslog server (OPS-R05, OPS-R07, QUE-R08)
  - idempotency: logger plugins buffer and retry; at-least-once delivery per plugin contract
  - on_failure: destination failure retried by plugin; results also kept in local SQLite
- Contract `extension_loading` [job] Thrift extension binaries -> operations (OPS-R08, OPS-R09, CAT-R02)
  - idempotency: extensions registered once per uuid; version checked before tables are exposed
  - on_failure: failed extension init leaves agent running without its tables

---
Gate status: OK
