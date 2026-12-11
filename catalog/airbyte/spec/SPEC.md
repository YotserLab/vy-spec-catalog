# Spec (generated; do not edit)

**Open-source data integration framework where connectors move data between sources and destinations through a line-delimited JSON message protocol with catalog, sync-mode and checkpoint semantics.**  (size L)

**Users:** connector_developer: Author of source and destination connectors built on the Airbyte CDK; platform_operator: Operator that runs the platform which orchestrates connectors as separate processes over stdin/stdout; data_engineer: User who configures connections, selects streams and chooses sync modes through the platform UI

**Scope:** connector protocol operations and message envelope; stream and configured catalogs; sync modes and destination behaviors; state and checkpoint lifecycle; change-data-capture connectors; CDK framework behaviors such as spec modification and SSH tunnels

**Out of scope:** Airbyte platform webapp and scheduler internals; dbt normalization internals; per-connector business logic; airbyte-protocol artifact code generation

## protocol (PRT) - The connector contract — spec, check, discover and read operations exchanged as typed JSON messages between platform and connector processes.
- **ConnectorSpecification**: connection_specification, config_spec, advanced_auth, oauth
- **AirbyteMessage**: type, record, state, log, spec, catalog, connection_status, trace, control
- **AirbyteConnectionStatus**: status, message
- **AirbyteLogMessage**: level, message, stack_trace
- **AirbyteTraceMessage**: type, emitted_at
- States AirbyteConnectionStatus: checked -> succeeded | failed
- `PRT-R01` Every connector exposes the same operations — spec, check, discover and read for sources, spec, check, discover and write for destinations.
- `PRT-R02` All connector traffic is line-delimited JSON AirbyteMessage envelopes on stdin and stdout, each discriminated by a type field.
- `PRT-R03` spec returns a ConnectorSpecification describing required configuration fields and supported authentication modes.
- `PRT-R04` SpecModifyingSource wraps a source to prune or mutate its specification without changing check, discover or read behavior.
- `PRT-R05` check validates a connection configuration and returns a connection status of succeeded or failed with an optional message.
- `PRT-R06` Exceptions raised during check are converted into a failed connection status instead of terminating the connector process.
- `PRT-R07` discover returns an AirbyteCatalog describing available streams without reading any records.
- `PRT-R08` read consumes a ConfiguredAirbyteCatalog and optional state and emits RECORD, STATE, LOG, TRACE and CONTROL messages.
- `PRT-R09` A STATE message must be the last message produced by a read; the platform uses it as the checkpoint for the next sync.
- `PRT-R10` LOG messages carry leveled log entries and TRACE messages carry status or performance signals such as estimates and stream status.
- `PRT-R11` Connector exceptions are classified as config, connection or transient errors so the platform can decide whether to fail or retry.
- `PRT-R12` A CONTROL message carries connector-emitted configuration updates that the platform persists for subsequent syncs.

**Stories:**
- `PRT-UC01` [P1] Platform discovers a connector's configuration contract (PRT-R03, PRT-R02)
  - Given a connector process, when the spec command runs, then a JSON spec message describing config fields is emitted on stdout
  - Given a wrapped SpecModifyingSource, when spec runs, then the returned specification has the pruned fields removed
- `PRT-UC02` [P1] Platform validates a connection before syncing (PRT-R05, PRT-R06, PRT-R11)
  - Given valid credentials, when check runs, then a succeeded connection status is returned
  - Given unreachable credentials, when check runs, then a failed connection status with a message is returned instead of a crash
- `PRT-UC03` [P1] Platform runs an end-to-end sync through the protocol (PRT-R07, PRT-R08, PRT-R09)
  - Given a configured catalog, when discover and read run in sequence, then discover emits only catalog messages and read emits records followed by a final STATE message
- `PRT-UC04` [P2] Connector reports progress and errors during a sync (PRT-R10, PRT-R12)
  - Given a running read, when the connector logs or estimates progress, then LOG and TRACE messages are interleaved with RECORD messages

## catalog (CAT) - Stream catalog and configured catalog contracts that declare schemas, sync modes, cursors, primary keys and generation semantics for a sync.
- **AirbyteStream**: name, namespace, json_schema, supported_sync_modes, cursor_field, default_cursor_field, source_defined_cursor, source_defined_primary_key, is_resumable, is_file_based
- **AirbyteCatalog**: streams
- **ConfiguredAirbyteCatalog**: stream, sync_mode, destination_sync_mode, cursor_field, primary_key, generation_id, minimum_generation_id, sync_id, include_files
- `CAT-R01` Every declared stream requires a name, a JSON schema and at least one supported sync mode.
- `CAT-R02` A stream's supported sync modes are a non-empty subset of full_refresh and incremental.
- `CAT-R03` A source-defined cursor field overrides any user-provided cursor; otherwise the user cursor or the default cursor applies.
- `CAT-R04` Cursor fields and primary keys are expressed as nested field paths made of arrays of strings.
- `CAT-R05` is_resumable marks streams whose reads can checkpoint mid-stream, allowing a full refresh to behave incrementally within a job.
- `CAT-R06` A configured catalog binds each selected stream to a sync_mode defaulting to full_refresh and a destination_sync_mode defaulting to append.
- `CAT-R07` An incremental sync_mode requires a cursor_field, and destination sync modes ending in dedup require a primary_key.
- `CAT-R08` generation_id, minimum_generation_id and sync_id carry monotonic identifiers that drive refresh and generation-cleanup behavior on the destination.
- `CAT-R09` include_files on a file-based stream determines whether the files associated with stream records are synced.
- `CAT-R10` Relational source discover excludes system namespaces and tables and attaches discovered primary keys to each stream.

**Stories:**
- `CAT-UC01` [P1] Connector declares its streams during discover (CAT-R01, CAT-R02, CAT-R10)
  - Given a database source, when discover runs, then the catalog lists user tables with JSON schemas and supported sync modes, excluding system tables
- `CAT-UC02` [P1] Engineer configures an incremental stream with a cursor (CAT-R03, CAT-R06, CAT-R07)
  - Given a stream with source_defined_cursor, when the user supplies another cursor_field, then the source-defined cursor wins
  - Given sync_mode incremental without a cursor_field, when the configured catalog is validated, then the configuration is rejected
- `CAT-UC03` [P2] Engineer configures deduplicated writes with a primary key (CAT-R04, CAT-R07)
  - Given destination_sync_mode append_dedup, when the catalog is configured, then a primary_key path list is required
- `CAT-UC04` [P3] Platform triggers a refresh using generation identifiers (CAT-R08)
  - Given a configured stream with minimum_generation_id set, when records carry generation ids, then the destination deletes data from generations below the minimum

## state (STC) - Checkpoint state exchanged between source and destination — state message types, per-stream vs global formats, and the destination pending-flushed-committed lifecycle.
- **AirbyteStateMessage**: type, global, stream, data, source_stats, destination_stats
- **AirbyteStreamState**: stream_descriptor, stream_state
- **AirbyteGlobalState**: shared_state, stream_state
- **DestStateLifecycleManager**: pending, flushed, committed
- States DestStateLifecycleManager: pending -> flushed -> committed
- `STC-R01` State messages carry a type of GLOBAL, STREAM or LEGACY, and an absent type is treated as LEGACY.
- `STC-R02` GLOBAL state holds one shared state plus per-stream states, STREAM state holds a single stream's isolated state, and LEGACY reads the deprecated data blob.
- `STC-R03` State managers convert between state formats so connectors can consume legacy state and emit the negotiated type.
- `STC-R04` The destination tracks each incoming state as pending until its associated records are flushed to storage.
- `STC-R05` A pending or flushed state becomes committed only after the associated records are committed to the destination.
- `STC-R06` Committed state messages are returned to the platform only after the data commit succeeds, so checkpoints never run ahead of data.
- `STC-R07` Destinations may commit records and emit the state message immediately on each state arrival when the commit is cheap.
- `STC-R08` Source state managers merge per-stream cursor state so every stream resumes from its own last checkpoint.
- `STC-R09` State messages emitted during a failed sync must not advance the checkpoint; only successfully processed data may be checkpointed.
- `STC-R10` A destination supports per-stream state flushing only for state types it declares compatible.

**Stories:**
- `STC-UC01` [P1] Incremental sync resumes from the last checkpoint (STC-R01, STC-R02, STC-R08)
  - Given a previous GLOBAL state, when read starts, then each stream resumes from its stored cursor
  - Given a LEGACY state blob, when read starts, then the state manager interprets the deprecated data field
- `STC-UC02` [P1] Destination checkpoints state atomically with data (STC-R04, STC-R05, STC-R06)
  - Given records buffered before a STATE message, when the state arrives, then records are flushed and committed before the state is emitted to the platform
  - Given a commit failure, when the state would be emitted, then the state is not returned and the checkpoint does not advance
- `STC-UC03` [P2] Destination commits on every state message (STC-R07)
  - Given a destination implementing commit-on-state, when a STATE message arrives, then pending records are committed immediately and the state is forwarded
- `STC-UC04` [P3] Connector migrates legacy state to a typed format (STC-R03)
  - Given a stored LEGACY state, when the connector initializes its state manager, then it can emit STREAM or GLOBAL typed state going forward

## sync-modes (SYM) - Sync mode semantics on both sides of a sync — full refresh vs incremental reads, and append, overwrite, dedup, update and soft-delete destination behaviors.
- **SyncMode**: full_refresh, incremental
- **DestinationSyncMode**: append, overwrite, append_dedup, update, soft_delete
- **SyncOperation**: object_name, sync_mode, json_schema, matching_keys
- `SYM-R01` full_refresh re-reads the entire stream on every sync while incremental reads only records changed since the last cursor.
- `SYM-R02` An incremental read requires a cursor field identifying new or modified records; without it only full refresh is possible.
- `SYM-R03` append writes records without deduplication and overwrite replaces the destination object's contents.
- `SYM-R04` append_dedup inserts new records and updates existing ones matched by primary key.
- `SYM-R05` update upserts records matched by primary key and soft_delete marks matched records as deleted rather than removing them.
- `SYM-R06` Destination sync modes ending in dedup require a primary key, while append, overwrite, update and soft_delete ignore it.
- `SYM-R07` generation_id and minimum_generation_id let destinations keep or delete record generations during refresh-style syncs.
- `SYM-R08` A destination catalog declares which destination sync modes each object supports, with its JSON schema and matching keys.
- `SYM-R09` Raw records land in destination staging before typed or normalized tables consume them, separating transport from final schema.

**Stories:**
- `SYM-UC01` [P1] Engineer runs an append-only sync to a warehouse (SYM-R01, SYM-R03)
  - Given a full_refresh stream, when the sync runs, then every record is emitted regardless of prior state
  - Given destination_sync_mode append, when records arrive, then they are written without deduplication
- `SYM-UC02` [P1] Engineer runs an incremental deduplicated sync (SYM-R02, SYM-R04, SYM-R06)
  - Given an incremental stream with a cursor, when the sync resumes, then only records after the cursor are read
  - Given append_dedup with a primary key, when a record matches an existing key, then the existing row is updated
- `SYM-UC03` [P2] Engineer mirrors deletes with soft_delete mode (SYM-R05)
  - Given destination_sync_mode soft_delete, when a delete record arrives, then the matched row is flagged deleted instead of physically removed
- `SYM-UC04` [P3] Platform performs a refresh that cleans old generations (SYM-R07)
  - Given a new generation_id on the configured stream, when records are written, then the destination deletes data belonging to generations below minimum_generation_id

## change-data-capture (CDC) - Change-data-capture connectors that stream database mutations through Debezium, with offsets, snapshots, schema history and replication-slot lifecycle.
- **CdcStream**: stream, cursor, replication_slot, offset
- **DebeziumState**: offset, transaction, schema_history
- **SnapshotMode**: initial, schema_only, when_needed, never
- States CdcStream: snapshotting -> streaming
- `CDC-R01` CDC connectors stream database change events through Debezium rather than polling tables.
- `CDC-R02` CDC state persists the replication offset so a restarted sync resumes from the stored position without re-reading history.
- `CDC-R03` An initial snapshot loads existing rows before streaming begins, and snapshot modes control whether schema-only or never snapshots occur.
- `CDC-R04` Debezium schema history is persisted so DDL changes captured during the sync survive a restart.
- `CDC-R05` Database replication slots retain write-ahead log on the source, and slot advancement must never discard history needed to resume.
- `CDC-R06` CDC records carry before and after images plus an operation type, and deletes are emitted as delete operations.
- `CDC-R07` Connectors reject degraded replication configurations, such as transaction-id wraparound on xmin cursors, with a config error instead of silently reading wrong data.
- `CDC-R08` CDC cursors are opaque serialized state blobs interpreted only by the connector, not generic JSON the platform inspects.
- `CDC-R09` A filenode or relation identity change invalidates position-based cursors so the affected stream restarts instead of skipping rows.

**Stories:**
- `CDC-UC01` [P1] Engineer enables CDC on a PostgreSQL source (CDC-R01, CDC-R02, CDC-R03)
  - Given CDC configured, when the sync starts, then an initial snapshot loads existing rows and subsequent changes stream as events
  - Given a stored offset, when the sync restarts, then reading resumes from the replication position
- `CDC-UC02` [P1] Sync survives restart without losing schema changes (CDC-R04, CDC-R05)
  - Given a DDL change mid-sync, when the connector restarts, then the persisted schema history still resolves the event
  - Given the replication slot lags, when the connector advances it, then it never moves past the offset needed for resume
- `CDC-UC03` [P2] Connector guards against degraded incremental modes (CDC-R07)
  - Given xmin replication on a wrapped-around database, when check runs, then a config error explains the degradation and suggests CDC
- `CDC-UC04` [P3] Table rewrite invalidates a position cursor (CDC-R09)
  - Given a VACUUM FULL changed the table filenode, when the next partition is created, then the affected stream restarts from the beginning

## connector-framework (FRM) - CDK building blocks connector authors use — base source/destination contracts, check operations, failure tracking, spec modification and SSH tunneling.
- **Source**: spec, check, discover, read
- **Destination**: spec, check, discover, write
- **FailureTrackingConsumer**: has_failed, start_tracked, accept_tracked, close
- **SshTunnel**: host, port, credentials
- `FRM-R01` Sources implement spec, check, discover and read while destinations implement spec, check, discover and write.
- `FRM-R02` AbstractDbSource check executes a configured list of check operations and maps connection errors to a failed status with a message.
- `FRM-R03` AbstractDbSource discover converts table metadata into an AirbyteCatalog with discovered primary keys and mapped column types.
- `FRM-R04` Read builds one message iterator per configured stream selected in the catalog.
- `FRM-R05` FailureTrackingAirbyteMessageConsumer marks failure on any exception, logs it and closes the consumer with the failure flag.
- `FRM-R06` SpecModifyingSource delegates all operations to a wrapped source while replacing only its spec output.
- `FRM-R07` Sources can route database connections through an SSH tunnel when the database is not directly reachable.
- `FRM-R08` Exceptions are classified into config, connection and transient categories so retry decisions differ per class.
- `FRM-R09` Database connections are closed in finally blocks even when check or discover throws, per NF03.
- `FRM-R10` Connector configuration is declared as JSON Schema in the spec, including secrets, required fields and conditional visibility.

**Stories:**
- `FRM-UC01` [P1] Developer implements a new JDBC source on AbstractDbSource (FRM-R01, FRM-R02, FRM-R03, FRM-R09)
  - Given a subclass implementing table discovery, when check and discover run, then check returns a status and discover returns a catalog without leaking connections
- `FRM-UC02` [P1] Developer reads selected streams with per-stream iterators (FRM-R04)
  - Given a configured catalog with two streams, when read runs, then two independent message iterators produce their records
- `FRM-UC03` [P2] Operator deploys a restricted variant of a connector (FRM-R06)
  - Given a SpecModifyingSource wrapper, when spec runs, then unsupported options are removed while check, discover and read delegate unchanged
- `FRM-UC04` [P3] Developer reaches a private database through a bastion (FRM-R07)
  - Given SSH tunnel parameters in the config, when the source connects, then database traffic flows through the tunnel

## Non-functional
- `NF01` Connector communication is line-delimited JSON over stdin and stdout; a STATE message must be the last message produced by a read.
- `NF02` Destination state advances through pending, flushed and committed stages and is returned to the platform only after the associated records are committed.
- `NF03` check and discover must release database connections even when they fail, closing resources in a finally path.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream airbytehq/airbyte at commit ccd6eb0692fe759f2b14fddddf278324574f87cb on the default branch; coverage is partial.
- `A02` Protocol model definitions live in the airbyte-protocol artifact; this spec cites their public semantics rather than generated code.
- `A03` The platform orchestrator that launches connector processes is outside this repo and is described only through the connector-side contract.

## Constraints
- **team**: Airbyte core team and connector community; Elastic-2.0 license
- **deadline**: na: continuous open-source development
- **budget_monthly**: na: open-source project
- **infra_allowed**: ['connector processes spawned per sync over stdin/stdout', 'PostgreSQL metadata store in the platform', 'Docker or local process execution for connectors', 'object storage or warehouse destinations for file-based streams']
- **infra_forbidden**: ['in-process function calls as the connector boundary', 'shared memory or direct DB access between platform and connector']

## Technical plan
- **language**: Kotlin/Java for the CDK and protocol model, Python for the Python CDK
- **build**: Gradle multi-module build (airbyte-cdk, airbyte-integrations)
- **connector_boundary**: separate OS processes exchanging line-delimited JSON AirbyteMessage envelopes on stdin/stdout (NF01)
- **cdc**: Debezium embedded inside connectors for database change-data-capture
- **catalog_model**: AirbyteStream, AirbyteCatalog and ConfiguredAirbyteCatalog value objects exchanged per operation
- **framework**: Source/Destination base classes with spec-modifying wrappers and failure-tracking consumers
- `D01` Connectors are separate processes speaking line-delimited JSON over stdin/stdout
  - because: NF01 fixes the transport; process isolation lets connectors run any language runtime and crash without taking down the platform
  - rejected: in-process plugin calls or a shared native library interface
  - accepted_loss: no compile-time type safety across the boundary; every message is validated JSON
  - revisit_when: per-message JSON overhead or throughput becomes a measured bottleneck
- `D02` A STATE message must be the last message emitted by a read and acts as the checkpoint
  - because: NF01 requires checkpoint semantics the platform can persist atomically per sync
  - rejected: per-record acknowledgements or interleaved state commits
  - accepted_loss: a crash mid-read loses progress since the last completed read
  - revisit_when: very large streams need finer-grained mid-read checkpoints
- `D03` Destination state advances through pending, flushed and committed before returning to the platform
  - because: NF02 guarantees checkpoints never run ahead of committed data
  - rejected: emitting state on arrival regardless of record commit outcome
  - accepted_loss: state delivery waits for the data commit, adding a small delay
  - revisit_when: destinations with cheap commits adopt the immediate-emit path of STC-R07
- `D04` CDC connectors stream database changes through Debezium instead of polling tables
  - because: log-based capture avoids table scans and captures deletes and schema history
  - rejected: timestamp or keyset polling over source tables
  - accepted_loss: replication slots retain WAL on the source and need operational monitoring (CDC-R05)
  - revisit_when: sources without logical replication or managed Debezium support need a polling fallback

## Data model
- **ConnectorSpecification**: connection_specification, config_spec, advanced_auth, oauth
- **AirbyteMessage**: type, record, state, log, spec, catalog, connection_status, trace, control
  - connection_status -> AirbyteConnectionStatus (one-to-one)
  - log -> AirbyteLogMessage (one-to-one)
  - trace -> AirbyteTraceMessage (one-to-one)
- **AirbyteConnectionStatus**: status, message
- **AirbyteLogMessage**: level, message, stack_trace
- **AirbyteTraceMessage**: type, emitted_at
- **AirbyteStream**: name, namespace, json_schema, supported_sync_modes, cursor_field, default_cursor_field, source_defined_cursor, source_defined_primary_key, is_resumable, is_file_based
  - streams -> AirbyteCatalog (many-to-one)
- **AirbyteCatalog**: streams
  - streams -> AirbyteStream (one-to-many)
- **ConfiguredAirbyteCatalog**: stream, sync_mode, destination_sync_mode, cursor_field, primary_key, generation_id, minimum_generation_id, sync_id, include_files
  - stream -> AirbyteStream (many-to-one)
  - sync_mode -> SyncMode (many-to-one)
  - destination_sync_mode -> DestinationSyncMode (many-to-one)
- **CdcStream**: stream, cursor, replication_slot, offset
  - stream -> AirbyteStream (many-to-one)
  - offset -> DebeziumState (many-to-one)
- **DebeziumState**: offset, transaction, schema_history
- **SnapshotMode**: initial, schema_only, when_needed, never
- **Source**: spec, check, discover, read
- **Destination**: spec, check, discover, write
- **FailureTrackingConsumer**: has_failed, start_tracked, accept_tracked, close
- **SshTunnel**: host, port, credentials
- **AirbyteStateMessage**: type, global, stream, data, source_stats, destination_stats
  - stream -> AirbyteStreamState (one-to-one)
  - global -> AirbyteGlobalState (one-to-one)
- **AirbyteStreamState**: stream_descriptor, stream_state
  - stream_descriptor -> AirbyteStream (many-to-one)
- **AirbyteGlobalState**: shared_state, stream_state
  - stream_state -> AirbyteStreamState (one-to-many)
- **DestStateLifecycleManager**: pending, flushed, committed
- **SyncMode**: full_refresh, incremental
- **DestinationSyncMode**: append, overwrite, append_dedup, update, soft_delete
- **SyncOperation**: object_name, sync_mode, json_schema, matching_keys
  - sync_mode -> SyncMode (many-to-one)

## Contracts
- Contract `connector_spec_command` [http] protocol -> connector-framework (PRT-R03, PRT-R04, FRM-R06, FRM-R10)
  - idempotency: spec is a pure function of the connector implementation; repeated calls return the same ConnectorSpecification
- Contract `connection_check` [http] protocol -> connector-framework (PRT-R05, PRT-R06, PRT-R11, FRM-R02, FRM-R09)
  - idempotency: check is side-effect free; it validates config and returns succeeded or failed
- Contract `catalog_discovery` [http] protocol -> catalog (PRT-R07, CAT-R01, CAT-R02, CAT-R10)
  - idempotency: discover reads metadata only and returns the same catalog while schemas are unchanged
- Contract `record_sync_stream` [queue] protocol -> state -> sync-modes (PRT-R08, PRT-R09, PRT-R10, STC-R04, STC-R05, STC-R06, SYM-R01)
  - idempotency: records carry stream identity and state checkpoints advance only after records commit
  - on_failure: failed reads emit no STATE advancement; exceptions are classified config/connection/transient so the platform decides retry vs fail
- Contract `cdc_replication` [queue] change-data-capture -> state (CDC-R01, CDC-R02, CDC-R05, CDC-R07, CDC-R08)
  - idempotency: the persisted Debezium offset lets a restarted sync resume without re-reading history
  - on_failure: degraded replication configurations are rejected as config errors instead of silently reading wrong data
- Contract `ssh_tunnel_routing` [http] connector-framework -> protocol (FRM-R07, FRM-R08)
  - idempotency: the tunnel is per-connection setup and is torn down with the connector process

---
Gate status: OK
