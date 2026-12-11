# Spec (generated; do not edit)

**Framework of lightweight data shippers (filebeat, metricbeat, heartbeat and others) that each collect or read data from one source type and ship normalized events to a configurable output.**  (size L)

**Users:** operator: Engineer who writes the beat YAML configuration (inputs, modules, outputs, processors) and runs the beat as a service or daemon; output_system: Downstream Elasticsearch, Logstash, Kafka or other output that receives batched events and returns acknowledgments; module_author: Contributor or operator who defines or enables metricbeat modules and metricsets for a monitored service

**Scope:** beat bootstrap: YAML config loading, CLI flag overrides, environment expansion, strict file permissions and keystore secrets; libbeat publishing pipeline: client publish modes, processors, in-memory/disk queues, output groups, bulk batching, retries and ACK tracking; filebeat-style harvesting: prospector file discovery, per-file harvesters, registry cursors persisted only after output ACK; metricbeat-style collectors: modules, metricsets, periodic gathering and event field conventions; shutdown semantics: two-stage client close, pipeline disconnect wait and forced queue close on timeout

**Out of scope:** Per-beat input details beyond the shared harvesting model (packetbeat decoders, winlogbeat channels, auditbeat rules); x-pack and Elastic Agent management features and the OTel receiver runtime; Output plugin wire formats in detail (Elasticsearch bulk protocol, Kafka message layout, Logstash codec); Kubernetes autodiscover provider internals and cloud SDK specifics; Kibana dashboards, fields documentation generation and packaging/release tooling

## runtime (RT) - Beat bootstrap and lifecycle — YAML configuration loading, flag and environment overrides, keystore secrets, output selection and graceful shutdown.
- **BeatConfig**: name, output, processors, logging, path_data, path_logs, path_home, shutdown_timeout
- **BeatInstance**: config, beater, pipeline, state
- **OutputGroup**: output_name, hosts, loadbalance, ssl, auth
- States BeatInstance: configured -> starting -> running -> stopping -> stopped
- States OutputGroup: loading -> active -> reloading -> failed
- `RT-R01` A beat is configured by a YAML file passed with -c; command-line -E and -c flag overrides beat file values.
- `RT-R02` Exactly one output plugin must be configured per beat; without it the beat cannot start.
- `RT-R03` Configuration values support environment variable expansion in the form ${VAR} or $VAR resolved at load time.
- `RT-R04` With strict.perms enabled the default, a config file readable or writable by group or others, or not owned by the beat user, fails startup.
- `RT-R05` Secrets such as passwords are kept in a keystore accessed via keystore commands instead of plaintext config values.
- `RT-R06` path.data, path.logs and path.home relocate the registry store, log files and default home directory per beat.
- `RT-R07` Modules are enabled through modules.d YAML files dropped next to the main config; each file configures one module instance.
- `RT-R08` Autodiscover providers generate input configurations dynamically from container or orchestration events and apply a template.
- `RT-R09` On SIGTERM or SIGINT inputs are stopped and the pipeline waits up to a configured timeout for outstanding event ACKs before closing.
- `RT-R10` After the wait timeout expires remaining queued events are dropped and the beat exits without delivering them.
- `RT-R11` Multiple output hosts under one output form a load-balanced group; a failed host is evicted from rotation after repeated errors.
- `RT-R12` A SIGHUP or configured reload signal re-reads the config file and swaps reloadable sections without restarting already running inputs.

**Stories:**
- `RT-UC01` [P1] Operator writes a beat config naming inputs, processors and one output and starts the beat (RT-R01, RT-R02, RT-R06)
  - Given a valid YAML config with one output, when the beat starts, then inputs are created and the pipeline connects to the output
  - Given no output configured, when the beat starts, then startup fails with a missing output error
- `RT-UC03` [P1] Operator shuts the beat down gracefully (RT-R09, RT-R10)
  - Given in-flight unacknowledged events, when SIGTERM arrives, then the beat waits up to the timeout then exits dropping leftovers
- `RT-UC02` [P2] Operator protects credentials by storing them in the keystore (RT-R05)
  - Given a keystore entry, when config references it, then the secret resolves at startup without appearing in the config file

## harvesting (HV) - File-oriented inputs — prospector file discovery, per-file harvesters, registry cursors persisted only after output ACK, and file lifecycle rules.
- **InputConfig**: id, paths, ignore_older, ignore_inactive, harvester_limit, clean_inactive, clean_removed, close_on_state_change, delete_enabled
- **File**: path, fingerprint, inode, modtime, size
- **Harvester**: source, offset, parsers, reader
- **RegistryEntry**: key, cursor, in_sync_state, ttl
- States File: discovered -> harvested -> inactive -> removed
- States Harvester: starting -> reading -> parked -> stopped
- States RegistryEntry: dirty -> in_sync -> cleaned
- `HV-R01` A prospector discovers files matching configured path globs and emits create, write, rename and delete filesystem events.
- `HV-R02` ignore_older skips files whose modification time is older than the configured threshold at discovery time.
- `HV-R03` ignore_inactive skips files whose modification time is not newer than a configured cutoff timestamp.
- `HV-R04` Each active file gets one harvester that reads new content incrementally from its stored position; idle files hold no reader goroutine.
- `HV-R05` harvester_limit caps simultaneously open files per input; excess files queue FIFO and are promoted when a slot frees.
- `HV-R06` A file cursor is written to the persistent registry only after the output acknowledges the events carrying those positions; unacknowledged offsets stay in memory.
- `HV-R07` Entries carrying pending unacknowledged updates cannot be garbage-collected by registry cleaning.
- `HV-R08` clean_inactive removes registry entries for files inactive longer than the duration; clean_removed drops state when the file is deleted.
- `HV-R09` close.on_state_change stops the harvester when the file becomes inactive, renamed or removed, per configured flags.
- `HV-R10` A renamed file updates its registry key to the new path instead of restarting from offset zero.
- `HV-R11` take_over migrates legacy input registry entries into the new input's keys on first start.
- `HV-R12` With delete.enabled the input removes a file only after it has been fully harvested and its harvester stopped, after a grace period.
- `HV-R13` Parsers attached to a harvester transform raw lines into structured event fields before publishing; parse failures are reported without stopping the harvester.
- `HV-R14` An input ID must be unique per input; duplicate IDs are rejected unless allow_deprecated_id_duplication is set.

**Stories:**
- `HV-UC01` [P1] Operator points an input at log paths and the beat tails new content continuously (HV-R01, HV-R02, HV-R04)
  - Given a glob matching active log files, when the input starts, then each file gets a harvester reading from its registry position
  - Given a file last modified before ignore_older, when the prospector scans it, then no harvester is created for it
- `HV-UC02` [P1] Beat restart resumes where it left off without re-reading shipped lines (HV-R06, HV-R07)
  - Given events ACKed by the output, when the beat restarts, then harvesters resume from the persisted cursor
  - Given events not yet ACKed, when the beat crashes, then those lines are re-read on restart
- `HV-UC03` [P2] Operator bounds file descriptor usage on hosts with many files (HV-R05)
  - Given harvester_limit smaller than matching files, when all slots are busy, then remaining files queue until a harvester closes
- `HV-UC04` [P2] Registry hygiene removes state for files that will never return (HV-R08, HV-R09, HV-R10, HV-R11)
  - Given a file deleted from disk, when clean_removed applies, then its registry entry is dropped
  - Given a file renamed in place, when the rename event arrives, then the registry key follows the new path

## collectors (CO) - Metricbeat-style periodic collectors — modules and metricsets that gather service metrics on a schedule and emit normalized events.
- **Module**: name, hosts, period, enabled
- **MetricSet**: name, period, collector
- **Event**: module, metricset, service_name, fields, timestamp
- **CollectorConfig**: module_d_files, autodiscover_template
- States MetricSet: configured -> scheduled -> gathering -> idle
- States Module: disabled -> enabled -> stopped
- `CO-R01` Modules are enabled through modules.d YAML files that configure module name, hosts and per-metricset options.
- `CO-R02` A module groups metricsets belonging to the same monitored service; each metricset is scheduled independently.
- `CO-R03` Each metricset gathers on its own period, defaulting to a module-level or built-in interval when not overridden.
- `CO-R04` Every gather produces events carrying module, metricset and service host fields plus metric-specific fields and a collection timestamp.
- `CO-R05` Users can define custom modules as YAML metricset definitions without writing Go code.
- `CO-R06` Light modules execute metricset definitions loaded from YAML for systems that only need command or HTTP collection.
- `CO-R07` Autodiscover providers translate container events into module configurations through templates, enabling or disabling them dynamically.
- `CO-R08` Collector events flow through the same processor and output pipeline as file events, gaining agent and host metadata.
- `CO-R09` A metricset that fails to gather reports the error and is retried on the next period instead of stopping the beat.
- `CO-R10` Metricset fields follow the module fields documentation; unknown fields are still published rather than rejected.

**Stories:**
- `CO-UC01` [P1] Operator enables a module for a service and metrics ship on schedule (CO-R01, CO-R02, CO-R03, CO-R04)
  - Given a modules.d file enabling system module, when each period fires, then events with module=system and cpu/memory fields are published
  - Given no period configured, when the metricset runs, then the default module interval applies
- `CO-UC02` [P2] Operator monitors dynamic containers without static config (CO-R07)
  - Given a docker autodiscover hint, when a container starts, then a generated module config starts collecting its metrics
- `CO-UC03` [P3] Module author ships a YAML-defined metricset for a new service (CO-R05, CO-R06, CO-R10)
  - Given a metricset YAML definition, when the module loads, then the metricset appears and publishes documented fields

## pipeline (PL) - libbeat publishing pipeline — client publish modes, processors, bounded queues, output groups, bulk batching, retries and acknowledgment tracking.
- **BeatClient**: publish_mode, event_listener, state
- **Event**: content, fields, timestamp, flags
- **PipelineQueue**: type, capacity, events
- **OutputGroup**: hosts, bulk_size, worker_count
- **BulkRequest**: events, items, ack_count
- States Event: queued -> dropped | retrying
- States BeatClient: open -> closing -> closed
- States BulkRequest: building -> sent -> acknowledged | failed
- `PL-R01` Every published event passes through the client's processor chain before entering the queue; a processor returning nil drops it.
- `PL-R02` A central queue decouples collectors from outputs; events are batched and pulled by output workers.
- `PL-R03` Default publish mode blocks when the queue is full, applying backpressure to collectors.
- `PL-R04` DropIfFull publish mode drops events when the queue is full so internal state processing can continue.
- `PL-R05` GuaranteedSend marks events so the output retries them until acknowledged.
- `PL-R06` Output workers group queued events into bulk requests up to a configured batch size and worker count.
- `PL-R07` A bulk request is acknowledged only when the output confirms acceptance; the ACK count flows back to client listeners in order.
- `PL-R08` A failed bulk send is retried with configurable max_retries and exponential backoff; after exhaustion events are dropped and logged.
- `PL-R09` Per-item failures inside an accepted bulk response are reported individually so only failed items are retried.
- `PL-R10` Queue implementations include in-memory ring, disk-spooled and slab queues selected by configuration; disk queue survives restarts.
- `PL-R11` Client close is two-stage: it stops accepting events first while ACKs for published events keep flowing until disconnect.
- `PL-R12` Outputs connect lazily and re-resolve hosts; a permanently failing output is removed from the group rotation.
- `PL-R13` The pipeline tracks filtered-out events internally so clients still receive ordered ACK callbacks.
- `PL-R14` Pipeline and queue depth are exposed as internal metrics for monitoring backpressure.

**Stories:**
- `PL-UC01` [P1] Operator ships events to Elasticsearch in bulk batches (PL-R01, PL-R02, PL-R06, PL-R07)
  - Given events queued, when a bulk batch fills, then workers send it and ACK propagates to the client listener
  - Given a processor drops an event, when the queue drains, then an ACK is still delivered in order
- `PL-UC02` [P1] Output goes down and events are retried without data loss within retry limits (PL-R08, PL-R05)
  - Given a bulk send failure, when retries remain, then the batch is resent with backoff
  - Given retries exhausted, when the failure persists, then events are dropped and a metric increments
- `PL-UC03` [P2] Operator protects memory under output outage (PL-R03, PL-R04, PL-R10)
  - Given a full memory queue, when a collector publishes, then it blocks until space frees
  - Given DropIfFull mode and a full queue, when a collector publishes, then the event is dropped immediately
- `PL-UC04` [P2] Beat restarts with disk queue retaining unsent events (PL-R10, PL-R11)
  - Given events persisted in the disk queue, when the beat restarts, then output workers resume draining them

## Non-functional
- `NF01` Harvested file positions are persisted only after the output acknowledges the events that carried them, bounding re-ingested data to unacknowledged batches.
- `NF02` A beat keeps running inputs independent of output health; a slow or down output applies backpressure through a bounded queue instead of crashing collectors.
- `NF03` On shutdown the pipeline waits a configurable timeout for outstanding acknowledgments before dropping remaining queued events.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream elastic/beats at commit 33e0d4fe3e5159cb193dd0566c444af2b5f7cab6 on branch main.
- `A02` Coverage is partial and focuses on libbeat shared mechanics plus filebeat harvesting and metricbeat collection; other beats reuse the same framework.
- `A03` x-pack code under the Elastic License is treated as out of scope; OSS (Apache-2.0) code defines the extracted rules.

## Constraints
- **team**: Upstream open-source project; spec describes extracted upstream behavior, not a product being built
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['go', 'yaml', 'sqlite-or-disk-registry']
- **infra_forbidden**: ['python-runtime-required']

## Technical plan
- **language**: Go — single static binary per beat built on the shared libbeat framework
- **config**: YAML files with env-var expansion, CLI flag overrides and keystore secrets
- **pipeline**: libbeat central queue (in-memory/disk) -> processor chain -> output worker groups with bulk batching and ACK tracking
- **harvesting**: prospector file discovery + per-file harvester + registry cursor persisted to disk/SQLite
- **collectors**: metricbeat modules and metricsets with autodiscover templates and periodic gathering
- **monitoring**: internal HTTP endpoint exposing pipeline, queue and harvester metrics
- `D01` One Go codebase: libbeat framework plus per-input beats (filebeat, metricbeat, heartbeat) sharing one pipeline
  - because: shared queue, retry and ACK machinery avoids duplicating delivery semantics per source type (NF02 keeps inputs running under output outage)
  - rejected: separate daemons per source each reimplementing queueing and retries
  - accepted_loss: one codebase couples release cadence and binary size across beats
  - revisit_when: a source type needs a runtime Go cannot host
- `D02` Registry cursor persisted only after the output acknowledges the batch
  - because: NF01 bounds re-ingested data to unacknowledged batches
  - rejected: persist file position when the event is read
  - accepted_loss: a crash replays the unacked tail of each file
  - revisit_when: an output without ACK semantics becomes primary
- `D03` Bounded central queue decouples collectors from outputs
  - because: NF02 applies backpressure to collectors instead of crashing them when outputs are slow or down
  - rejected: synchronous per-event send from input to output
  - accepted_loss: queue memory/disk is bounded by config and DropIfFull can lose events
  - revisit_when: workloads require strict per-event ordering end to end

## Data model
- **Module**: name, hosts, period, enabled
- **MetricSet**: name, period, collector
- **Event**: module, metricset, service_name, fields, timestamp, content, flags
  - module -> Module (many-to-one)
  - metricset -> MetricSet (many-to-one)
- **CollectorConfig**: module_d_files, autodiscover_template
- **InputConfig**: id, paths, ignore_older, ignore_inactive, harvester_limit, clean_inactive, clean_removed, close_on_state_change, delete_enabled
  - paths -> Harvester (one-to-many)
- **File**: path, fingerprint, inode, modtime, size
- **Harvester**: source, offset, parsers, reader
  - source -> File (many-to-one)
- **RegistryEntry**: key, cursor, in_sync_state, ttl
  - key -> File (one-to-one)
- **BeatClient**: publish_mode, event_listener, state
- **PipelineQueue**: type, capacity, events
- **OutputGroup**: hosts, bulk_size, worker_count, output_name, loadbalance, ssl, auth
- **BulkRequest**: events, items, ack_count
  - events -> Event (one-to-many)
- **BeatConfig**: name, output, processors, logging, path_data, path_logs, path_home, shutdown_timeout
- **BeatInstance**: config, beater, pipeline, state
  - config -> BeatConfig (many-to-one)

## Contracts
- Contract `ship-events` [event] pipeline -> elasticsearch -> logstash -> kafka (PL-R05, PL-R06, PL-R07, PL-R08, PL-R09)
  - idempotency: no event idempotency key; loss bounded by ACK-then-persist cursor (NF01)
  - on_failure: bulk send retried with backoff up to max_retries, then dropped and counted
- Contract `publish-to-queue` [event] harvesting -> pipeline (PL-R02, PL-R03, PL-R04, HV-R10, HV-R11)
  - idempotency: events deduplicated only by registry cursor position
  - on_failure: publish blocks or drops per publish_mode; cursor stays at last ACK
- Contract `collect-metrics` [job] collectors -> pipeline (CO-R01, CO-R02, CO-R05, CO-R08)
  - idempotency: periodic metricset runs may overlap; last write wins per timestamp
  - on_failure: failed collection logged and retried on next period; beat keeps running
- Contract `expose-metrics` [http] runtime -> prometheus (RT-R08, RT-R09, PL-R14)
  - idempotency: GET-only monitoring endpoint

---
Gate status: OK
