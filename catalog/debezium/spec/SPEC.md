# Spec (generated; do not edit)

**Debezium captures row-level changes from databases via transaction logs or change streams and emits them as events to Kafka Connect, Debezium Engine or embedded runtimes.**  (size L)

**Users:** platform_engineer: Configures connectors, snapshot modes, offset stores and topics to stream database changes downstream.; connector_developer: Implements new connectors on the Debezium SPI and extends core pipeline behavior.; downstream_consumer: Consumes change events from Kafka topics to update search indexes, caches, warehouses or other systems.

**Scope:** connector and task lifecycle; snapshot modes and incremental snapshots; offset contexts and backing stores; change event envelope and topic/schema handling

**Out of scope:** individual database connector internals beyond shared patterns; Kafka Connect framework itself; Kafka broker administration; Debezium Server UI

## connectors (CON) - Connector and task lifecycle, configuration validation, runtime integration with Kafka Connect and standalone engines, and error handling.
- **Connector**: name, task_class, version
- **ConnectorTask**: id, config, offset_context, change_event_source_coordinator
- **ConnectorConfig**: hostname, port, database_include_list, table_include_list, snapshot_mode, tasks_max
- **ErrorHandler**: behavior, max_retries
- States ConnectorTask: stopped -> starting -> snapshotting -> streaming -> stopped | failed
- `CON-R01` A connector implementation pairs a Connector entry point with one or more ConnectorTask classes and reports its version and task support.
- `CON-R02` Each task binds to one source database instance and captures only databases, schemas and tables allowed by its include and exclude filters.
- `CON-R03` Connector configuration is validated at startup through strongly typed field definitions with required flags, defaults, validators and documentation.
- `CON-R04` A task runs a coordinator that executes the snapshot phase and then the streaming phase, each restartable independently.
- `CON-R05` Captured events flow through the pipeline to whichever runtime hosts the connector: Kafka Connect, Debezium Engine, Debezium Server or embedded.
- `CON-R06` Runtime errors during event processing are routed to an error handler that decides between failing the task and skipping the offending event.
- `CON-R07` Connectors expose JMX metrics for snapshot progress, streaming throughput and emitted event counts.
- `CON-R08` Schema changes detected in the source database are emitted as schema change events so downstream schemas evolve with the tables.
- `CON-R09` Operators trigger administrative actions such as incremental snapshots through a signal channel (Kafka topic, file, JMX or embedded).
- `CON-R10` Heartbeat events are emitted on a dedicated topic when captured topics stay idle so consumers can detect a stalled connector.
- `CON-R11` Delivery is at-least-once; consumers must deduplicate because offsets commit asynchronously relative to emitted events.
- `CON-R12` A failed task restarts from its last committed offset and resumes streaming instead of restarting the snapshot when a valid offset exists.
- `CON-R13` Connectors whose source spans multiple partitions (for example replica sets) map each source partition to an independent offset partition.
- `CON-R14` Common options such as snapshot.mode and heartbeat are shared via a common connector config; connector-specific options live in each connector's own config class.
- `CON-R15` Debezium Engine hosts connectors without Kafka Connect and delivers each record to a user-provided consumer function.

**Stories:**
- `CON-UC01` [P1] Platform engineer captures a database into Kafka topics (CON-R02, CON-R03, CON-R04, CON-R05)
  - Given a connector config with include filters, when the task starts, then only matching tables are captured
  - Given an invalid config, when the task starts, then validation fails before any event is emitted
  - Given a fresh database, when the task starts, then it snapshots first and then streams changes
- `CON-UC02` [P2] Operator inspects connector health and throughput (CON-R07, CON-R10)
  - Given an idle connector, when the heartbeat interval elapses, then a heartbeat event is emitted on the heartbeat topic
  - Given a running task, when JMX metrics are queried, then snapshot and streaming counters are exposed
- `CON-UC03` [P2] Connector developer adds a new database connector on the shared SPI (CON-R01, CON-R04, CON-R14, CON-R15)
  - Given a new Connector and ConnectorTask implementation, when hosted by Debezium Engine, then it runs the same snapshot-then-stream lifecycle

## snapshots (SNAP) - Snapshot modes that decide when table data is copied, chunked snapshot reads, and signal-driven incremental snapshots.
- **Snapshot**: mode, type, data_collections, chunk_size, window_open
- **IncrementalSnapshot**: id, data_collections, additional_condition, chunk_size, status
- **SnapshotSignal**: type, data, status
- States IncrementalSnapshot: requested -> window_open -> chunked_read -> window_closed | paused | stopped | failed
- States SnapshotSignal: received -> validated -> executed | rejected
- `SNAP-R01` snapshot.mode selects one of initial, initial_only, when_needed, when_needed_no_data, no_data, always, recovery, configuration_based or a custom implementation.
- `SNAP-R02` initial mode snapshots schema and data when no usable offset exists or when the schema is incomplete, then transitions to streaming.
- `SNAP-R03` when_needed mode snapshots data only when the schema changed or the offset is unusable, otherwise it goes straight to streaming.
- `SNAP-R04` no_data mode snapshots schema only and never copies table rows.
- `SNAP-R05` always mode re-snapshots schema and data on every startup regardless of stored offsets.
- `SNAP-R06` recovery mode re-snapshots only the data required to recover a consistent streaming position.
- `SNAP-R07` configuration_based mode decides via snapshot.mode.configuration.based.snapshot.data and .schema whether each is captured.
- `SNAP-R08` Snapshot rows are read in chunks bounded by fetch size and thread count so memory stays constant for large tables.
- `SNAP-R09` An execute-snapshot signal names the data collections to capture and an optional additional condition restricting rows.
- `SNAP-R10` Incremental snapshot reads happen in chunks of incremental.snapshot.chunk.size rows to bound each query.
- `SNAP-R11` Open and close window signals bracket the period during which streaming changes to snapshotted rows are also captured, keeping the snapshot consistent.
- `SNAP-R12` pause, resume and stop snapshot signals control a running incremental snapshot without restarting the connector.
- `SNAP-R13` A blocking snapshot pauses streaming while a consistent snapshot of selected tables runs to completion.
- `SNAP-R14` Snapshot rows are emitted with operation r (read) so consumers can distinguish backfill events from live changes.
- `SNAP-R15` When incremental.snapshot.allow.schema.changes is enabled, DDL during an incremental snapshot forces re-selection of the current chunk.

**Stories:**
- `SNAP-UC01` [P1] Engineer bootstraps a connector with a full initial snapshot (SNAP-R01, SNAP-R02, SNAP-R08, SNAP-R14)
  - Given a database with no prior offset, when the connector starts in initial mode, then schema and all table rows are snapshotted in chunks before streaming begins
  - Given snapshot rows emitted, when a consumer reads them, then each carries op r
- `SNAP-UC02` [P1] Operator refreshes a subset of tables without a full re-snapshot (SNAP-R09, SNAP-R10, SNAP-R11, SNAP-R12)
  - Given an execute-snapshot signal for one table, when processed, then the table is re-read in chunks while streaming continues for other tables
  - Given a pause signal mid-snapshot, when processed, then chunk reads halt until a resume signal arrives
- `SNAP-UC03` [P2] Engineer avoids data copy on schema-only capture (SNAP-R04, SNAP-R07)
  - Given snapshot.mode no_data, when the connector starts, then schemas are captured but no rows are emitted
  - Given configuration_based mode with data disabled, when the connector starts, then only the configured parts are captured

## offsets (OFF) - Per-partition offset contexts that record source positions, pluggable offset backing stores and asynchronous commit policies.
- **OffsetContext**: partition, offset, transaction_context
- **OffsetStore**: type, location, flush_interval
- **OffsetCommitPolicy**: mode, interval
- `OFF-R01` Each connector task maintains an offset context per source partition storing positions such as binlog coordinates, LSNs or oplog timestamps.
- `OFF-R02` Offsets are persisted through a pluggable backing store: Kafka Connect offset topics, the file store, JDBC, Redis or NATS.
- `OFF-R03` The always commit policy flushes offsets on every processed message; the periodic policy flushes at most once per configured interval.
- `OFF-R04` offset.flush.interval.ms controls the minimum time between periodic commits and defaults to 60 seconds in Debezium Engine.
- `OFF-R05` On restart the connector loads the last committed offset and resumes streaming from that position.
- `OFF-R06` A missing or unusable offset makes the snapshot mode decide recovery, for example when_needed triggers a fresh snapshot.
- `OFF-R07` Offset commits are asynchronous to event emission, so a crash between emit and commit replays already-sent events.
- `OFF-R08` Connectors with transaction metadata record the last processed transaction id in the offset for downstream transaction events.
- `OFF-R09` Each source partition owns an independent offset key so parallel tasks never share a position.
- `OFF-R10` The file offset store persists offsets to a local file and is the default backing store for Debezium Engine.
- `OFF-R11` JDBC, Redis and NATS offset stores let non-Kafka deployments persist positions durably.
- `OFF-R12` Heartbeat events advance the offset even when no data events flow, so idle connectors still make progress.
- `OFF-R13` Offsets are validated against the source on load; an offset pointing past retained history triggers re-snapshot behavior.
- `OFF-R14` Offset storage failures surface through the task's error handling rather than silently dropping positions.

**Stories:**
- `OFF-UC01` [P1] Connector resumes streaming after a restart without re-snapshotting (OFF-R01, OFF-R05, OFF-R09)
  - Given a committed offset at binlog position X, when the task restarts, then streaming resumes from X for that partition
  - Given two source partitions, when offsets commit, then each partition keeps its own position
- `OFF-UC02` [P2] Operator tunes commit frequency for throughput versus durability (OFF-R03, OFF-R04, OFF-R07)
  - Given periodic policy with a 60 second interval, when events flow faster, then offsets flush at most once per interval
  - Given a crash after emission but before commit, when the task restarts, then already-emitted events may be replayed
- `OFF-UC03` [P3] Serverless deployment persists offsets without Kafka (OFF-R02, OFF-R10, OFF-R11)
  - Given Debezium Engine with the file store, when the engine stops, then offsets are readable from the offset file on next start
  - Given a JDBC offset store, when the engine runs, then positions persist in the configured database table

## events (EVT) - Change event envelope structure, topic naming, schema registry integration, heartbeat/schema/transaction auxiliary events and transforms.
- **ChangeEvent**: key, value, before, after, source, op, ts_ms, transaction
- **Envelope**: before, after, source, op, ts_ms, transaction
- **TopicNamingStrategy**: data_change_topic, schema_change_topic, heartbeat_topic, transaction_topic
- `EVT-R01` Each data change event carries before and after row images, a source metadata block, an operation code and a timestamp.
- `EVT-R02` Operation codes are c for create, u for update, d for delete, r for snapshot read and t for truncate where supported.
- `EVT-R03` Snapshot rows use op r while streamed changes use c, u or d so consumers can distinguish backfill from live traffic.
- `EVT-R04` Topic names are produced by a pluggable naming strategy that yields separate topics for data changes, schema changes, heartbeats and transactions.
- `EVT-R05` The default topic pattern is serverName.schemaName.tableName for data changes, serverName for schema changes and __debezium-heartbeat for heartbeats.
- `EVT-R06` Schema change events describing DDL are published on the schema change topic whenever captured tables evolve.
- `EVT-R07` Heartbeat events are emitted on the heartbeat topic at a configurable interval while data topics remain idle.
- `EVT-R08` Transaction metadata events are emitted on the transaction topic when configured and the source database supports transactions.
- `EVT-R09` When a schema registry is configured, event schemas are registered and referenced by id; otherwise schemas travel embedded with the events.
- `EVT-R10` Single message transforms in the runtime can filter, mask fields, route or reshape events before they reach the destination topics.
- `EVT-R11` The event source block includes connector name, database, schema, table, snapshot flag and source timestamp for traceability.
- `EVT-R12` The event key identifies the changed row, typically its primary key, while the value carries the full before/after envelope.
- `EVT-R13` Tombstone events with a null value may follow delete events depending on the runtime's delete handling configuration.
- `EVT-R14` Notification channels report snapshot and streaming progress such as started, completed or aborted to operators via logs, JMX or sinks.

**Stories:**
- `EVT-UC01` [P1] Consumer applies change events to a downstream system (EVT-R01, EVT-R02, EVT-R11, EVT-R12)
  - Given an update on table orders, when the event arrives, then it carries before and after images plus source metadata and op u
  - Given a delete, when the event arrives, then op is d and the key still identifies the deleted row
- `EVT-UC02` [P2] Engineer routes events to per-table topics with schema registry (EVT-R04, EVT-R05, EVT-R09)
  - Given the default naming strategy, when a change on db.inventory.customers occurs, then it lands on serverName.inventory.customers
  - Given a schema registry configured, when the first event of a table is emitted, then its schema is registered and referenced
- `EVT-UC03` [P3] Operator masks PII before events reach Kafka (EVT-R10)
  - Given a filter or mask transform configured, when an event passes through, then the emitted record has the transformed fields

## Non-functional
- `NF01` Change events must carry enough source metadata (table, timestamp, operation) for consumers to order and deduplicate them.
- `NF02` Offsets must be committed asynchronously without blocking event emission so throughput is not coupled to storage latency.
- `NF03` Snapshot reads must be chunked to bound memory regardless of table size.
- `NF04` The engine must run both inside Kafka Connect and standalone (Debezium Engine, Server, embedded) from the same connector code.

## Assumptions (assumed, not confirmed)
- `A01` Assumed the spec covers the shared debezium-connector-common pipeline and APIs; connector-specific quirks of each database are out of scope.
- `A02` Assumed exactly-once delivery is not guaranteed and consumers handle duplicates; only at-least-once semantics are provided.
- `A03` Assumed signal channels (Kafka topic, file, JMX) are interchangeable transports for the same signal actions.

## Constraints
- **team**: na: community-maintained open-source project stewarded by the Debezium community
- **deadline**: na: no fixed deadline; releases follow the upstream maintainers
- **budget_monthly**: na: open-source CDC framework; users bring their own Kafka and databases
- **infra_allowed**: ['java', 'kafka-connect', 'kafka', 'jdbc', 'postgresql', 'mysql', 'mongodb', 'redis', 'nats']

## Technical plan
- **language**: Java (Debezium connectors on the Connect SPI)
- **runtime**: Kafka Connect workers, or standalone Debezium Engine/Server/embedded from the same connector code (NF04)
- **capture**: Per-database capture plugins over JDBC drivers or native change streams
- **delivery**: Change events emitted as Kafka records through Connect, or to engine-provided consumers
- **offsets**: Pluggable offset stores: Kafka Connect offset topics, file, JDBC, Redis or NATS
- **schema_handling**: Optional Schema Registry integration plus runtime single-message transforms
- `D01` Connectors are runtime-agnostic and run identically inside Kafka Connect and standalone engine hosts
  - because: constraints.infra_allowed includes kafka-connect and kafka; NF04 requires one connector codebase for both hosted and embedded deployments
  - rejected: Separate connector implementations per runtime
  - accepted_loss: The Connect record/offset abstractions leak into every connector
  - revisit_when: A runtime needs semantics the Connect SPI cannot express
- `D02` Each task runs a coordinator that executes a snapshot phase followed by a streaming phase
  - because: CON-R04 and SNAP-R01 to SNAP-R07 define snapshot modes that establish a consistent position before streaming resumes
  - rejected: Streaming-only capture with no snapshot phase
  - accepted_loss: Initial snapshots delay time-to-first-event on large tables (mitigated by chunking, NF03)
  - revisit_when: Use cases emerge that need pure streaming without any backfill
- `D03` Offsets are committed asynchronously relative to event emission, giving at-least-once delivery
  - because: NF02 decouples throughput from offset storage latency; CON-R11 and OFF-R07 document replay on crash
  - rejected: Synchronous offset commit per event (exactly-once claim)
  - accepted_loss: Consumers must deduplicate; a crash between emit and commit replays events
  - revisit_when: Downstream consumers cannot tolerate duplicates
- `D04` Offset persistence is pluggable so non-Kafka deployments can use file, JDBC, Redis or NATS stores
  - because: constraints allow jdbc/redis/nats and OFF-R02, OFF-R10, OFF-R11 define the store interface
  - rejected: Hard-coding Kafka Connect offset topics as the only backing store
  - accepted_loss: Each store backend needs its own failure and validation semantics
  - revisit_when: Offset store implementations diverge in recovery guarantees
- `D05` Incremental snapshots are driven by execute-snapshot signals with open/close window signals keeping streaming consistent
  - because: SNAP-R09 to SNAP-R13 let operators re-snapshot selected collections without restarting the task
  - rejected: Restart-based re-snapshotting for every incremental need
  - accepted_loss: Window bookkeeping adds state that must survive task failover
  - revisit_when: Signal-driven windows prove unreliable under partition-heavy sources

## Data model
- **Connector**: name, task_class, version
- **ConnectorTask**: id, config, offset_context, change_event_source_coordinator
  - config -> ConnectorConfig (many-to-one)
  - offset_context -> OffsetContext (many-to-one)
- **ConnectorConfig**: hostname, port, database_include_list, table_include_list, snapshot_mode, tasks_max
- **ErrorHandler**: behavior, max_retries
- **ChangeEvent**: key, value, before, after, source, op, ts_ms, transaction
- **Envelope**: before, after, source, op, ts_ms, transaction
- **TopicNamingStrategy**: data_change_topic, schema_change_topic, heartbeat_topic, transaction_topic
- **OffsetContext**: partition, offset, transaction_context
- **OffsetStore**: type, location, flush_interval
- **OffsetCommitPolicy**: mode, interval
- **Snapshot**: mode, type, data_collections, chunk_size, window_open
- **IncrementalSnapshot**: id, data_collections, additional_condition, chunk_size, status
- **SnapshotSignal**: type, data, status

## Contracts
- Contract `cdc-event-stream` [event] connectors -> Kafka -> Debezium Engine (CON-R04, CON-R05, CON-R11, CON-R12, EVT-R01, EVT-R02)
  - idempotency: At-least-once delivery; consumers deduplicate via source metadata and offsets (CON-R11, NF01)
  - on_failure: ErrorHandler routes failures to fail/skip/warn per config; a failed task restarts from the last committed offset (CON-R06, CON-R12)
- Contract `schema-change-events` [event] events -> Schema Registry -> Downstream Consumers (CON-R08, EVT-R06, EVT-R09)
  - idempotency: DDL changes are emitted once per detected schema change on the schema topic (EVT-R06)
  - on_failure: Schema change emission failures follow the task error handler; the streaming position is preserved
- Contract `heartbeat-events` [event] events -> Downstream Consumers (CON-R10, EVT-R07, OFF-R12)
  - idempotency: Heartbeats fire at a configurable interval while data topics stay idle, advancing offsets (EVT-R07, OFF-R12)
  - on_failure: Heartbeat emission failure does not stop data capture; it retries on the next interval
- Contract `offset-commit` [job] offsets -> Offset Stores (OFF-R01, OFF-R02, OFF-R03, OFF-R04, OFF-R05, OFF-R06, OFF-R07, OFF-R14)
  - idempotency: Periodic commits flush positions at offset.flush.interval.ms; per-partition keys prevent cross-task sharing (OFF-R03, OFF-R09)
  - on_failure: Store failures surface through task error handling rather than silently dropping positions (OFF-R14)
- Contract `snapshot-signals` [event] Signal Topic -> snapshots (CON-R09, SNAP-R09, SNAP-R11, SNAP-R12, SNAP-R13)
  - idempotency: Execute/pause/resume/stop/window signals are idempotent state transitions on the running snapshot (SNAP-R09 to SNAP-R13)
  - on_failure: Unknown or malformed signals are rejected; the snapshot keeps its current window state
- Contract `debezium-engine-delivery` [event] connectors -> Debezium Engine (CON-R15)
  - idempotency: Engine delivers each record to the user-provided consumer with the same at-least-once semantics (CON-R15, NF04)
  - on_failure: Consumer exceptions route to the engine's error handling; offsets follow the configured commit policy

---
Gate status: OK
