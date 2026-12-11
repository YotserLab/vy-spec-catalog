# Spec (generated; do not edit)

**Metrics monitoring server that scrapes instrumented targets on a schedule, stores samples in a local TSDB, evaluates recording and alerting rules and forwards metrics remotely.**  (size M)

**Users:** operator: Engineer who writes the Prometheus configuration (scrape jobs, rules, remote endpoints) and runs the server; alert_consumer: Downstream Alertmanager or operator tooling that receives fired alerts and rule health state; federating_server: Another Prometheus instance or scraper that pulls metrics from this server's federation endpoint; remote_storage: External TSDB or queue endpoint that receives samples through remote write

**Scope:** scrape job configuration, service discovery providers, target relabeling and metric relabeling; target lifecycle, scrape health, honor labels/timestamps and per-scrape sample, target and label limits; staleness markers emitted when a series disappears between scrapes; TSDB head and persisted blocks, WAL replay, retention by time/size/disk percentage, compaction and tombstone deletes; recording rules and alerting rules with for, keep_firing_for, ALERTS and ALERTS_FOR_STATE outputs; remote write queueing, retry, relabeling, metadata shipping, remote read and the federation endpoint

**Out of scope:** PromQL expression language semantics beyond what rules consume; Alertmanager routing, silences, inhibition and notification delivery; UI console rendering, React application and static assets; Service discovery provider-specific authentication details and cloud SDK behavior; Remote write receiver implementations on third-party storage systems; Authentication, TLS termination and reverse-proxy concerns of the HTTP API; Thanos, Cortex and Mimir clustering extensions

## scraping (SCR) - Scrape job configuration, service discovery, target lifecycle, relabeling, label conflict resolution and per-scrape limits that produce time-series samples.
- **ScrapeConfig**: job_name, scrape_interval, scrape_timeout, honor_labels, honor_timestamps, track_timestamps_staleness, sample_limit, target_limit, label_limit, body_size_limit, relabel_configs, metric_relabel_configs, service_discovery_configs, static_configs
- **Target**: job, instance, discovered_labels, labels, health, last_error, last_scrape, scrape_duration_seconds, scrape_samples_scraped
- **ServiceDiscoveryProvider**: provider_type, refresh_interval, target_groups
- States Target: discovered -> relabeled -> up | down | dropped
- States ScrapeConfig: active -> reloaded | rejected
- `SCR-R01` Every scrape job requires a non-empty job_name that is unique across all loaded configuration sources.
- `SCR-R02` A scrape timeout greater than the job scrape interval is rejected; a zero timeout defaults to the smaller of the global timeout and the interval.
- `SCR-R03` A zero-valued per-job sample_limit, target_limit, label_limit or body_size_limit inherits the corresponding global limit rather than meaning unlimited.
- `SCR-R04` A static target address containing a slash is rejected at config load because targets must be host and port pairs, not URLs.
- `SCR-R05` With honor_labels false, a target label wins over a colliding scraped label and the displaced scraped label is kept under an exported_ prefixed name.
- `SCR-R06` With honor_labels true, a scraped label wins on conflict and target labels are only added when the series does not already define them.
- `SCR-R07` With honor_timestamps false the server assigns the scrape timestamp to every sample, ignoring timestamps exposed by the target.
- `SCR-R08` relabel_configs decide whether a discovered target is dropped or kept before scraping; metric_relabel_configs decide whether an individual scraped sample is kept or dropped after the scrape.
- `SCR-R09` Exceeding target_limit makes the whole scrape pool fail with a target_limit exceeded error instead of scraping a subset of targets.
- `SCR-R10` Exceeding sample_limit fails that target's scrape with a sample limit error while earlier samples in the same append may already be committed.
- `SCR-R11` When a series present in the previous scrape is absent from the current scrape, a staleness marker sample is appended so queries stop returning it after the lookback delta.
- `SCR-R12` Service discovery providers deliver target groups asynchronously and Prometheus merges their output with static_configs for the same job.
- `SCR-R13` A target that disappears because its provider stopped reporting it is removed and marked down rather than left scraping forever.
- `SCR-R14` Exceeding label_limit or the label name or value length limits fails the scrape of that target with a limit error.

**Stories:**
- `SCR-UC01` [P1] Operator defines a scrape job over static targets and the server scrapes them on interval (SCR-R01, SCR-R02, SCR-R12)
  - Given a valid job with static targets, when the config loads, then each target enters the pool with job and instance labels
  - Given a scrape timeout larger than the interval, when the config is validated, then loading fails with an error naming the job
- `SCR-UC02` [P1] Server ingests scraped samples with label conflicts resolved per honor_labels (SCR-R05, SCR-R06, SCR-R07, SCR-R08)
  - Given honor_labels false and a scraped label colliding with instance, when the sample is stored, then the target value wins and the scraped value is preserved as exported_instance
  - Given honor_timestamps false, when a target exposes its own timestamps, then stored samples carry the server scrape time
- `SCR-UC03` [P2] Scrape limits protect the TSDB from oversized targets (SCR-R03, SCR-R09, SCR-R10, SCR-R14)
  - Given target_limit smaller than discovered targets, when the pool refreshes, then scraping stops with a target_limit exceeded error
  - Given sample_limit exceeded after metric relabeling, when the scrape appends, then the scrape reports a sample limit error
- `SCR-UC04` [P2] Series churn produces staleness markers instead of lingering values (SCR-R11, SCR-R13)
  - Given a series scraped last interval and absent now, when the scrape completes, then a stale NaN marker is appended for it
  - Given a provider stops reporting a target, when discovery updates, then the target is marked down and removed
- `SCR-UC05` [P3] Operator filters targets and samples with relabel rules (SCR-R08)
  - Given a relabel rule dropping a target label value, when discovery produces the target group, then the target never enters the scrape pool

## storage (STB) - Local TSDB lifecycle: WAL-backed head, persisted 2-hour blocks, retention by time and size, compaction, tombstone deletes, staleness markers, out-of-order samples, exemplars and snapshots.
- **HeadBlock**: min_time, max_time, series_count, chunk_count, wal_position
- **PersistedBlock**: ulid, min_time, max_time, size_bytes, compaction_level, tombstones
- **Series**: labels_hash, ref, chunk_refs
- **Sample**: series_ref, timestamp, value, histogram
- **Tombstone**: series_ref, mint, maxt
- **Exemplar**: series_ref, labels, value, timestamp
- **WALSegment**: index, size_bytes, checksum
- States PersistedBlock: compacting -> persisted -> retention_deleted
- States Series: appended -> queried -> tombstoned | evicted
- States HeadBlock: open -> compacted_to_block | truncated
- `STB-R01` When neither retention time nor retention size is configured, samples are retained for 15 days by default.
- `STB-R02` Retention size accepts a byte limit and a disk percentage; when both are set the percentage limit prevails.
- `STB-R03` Persisted blocks cover aligned 2-hour time ranges by default, and compaction produces blocks spanning at most a configured maximum block duration.
- `STB-R04` Every append is written to the WAL before being visible in the head, and a restart replays WAL segments to rebuild head state.
- `STB-R05` Out-of-order samples are only accepted within a configurable time window; the default window of zero disables out-of-order ingestion entirely.
- `STB-R06` An in-memory out-of-order chunk holds at most 32 samples by default before the chunk must be flushed.
- `STB-R07` Deleting series through the admin API requires the admin API to be enabled and at least one match[] selector; deletes are recorded as tombstones covering the requested time range.
- `STB-R08` Tombstoned samples stay on disk until tombstones are cleaned; cleaning tombstones is a separate admin operation that frees the space.
- `STB-R09` The admin snapshot operation writes a copy of persisted blocks to a snapshots directory and can optionally skip the head data.
- `STB-R10` Exemplars are stored in a bounded circular buffer per series governed by a configured maximum exemplar count.
- `STB-R11` A series whose newest sample is older than the lookback delta returns no data point, and staleness markers make that boundary explicit for range queries.
- `STB-R12` Head memory is truncated once it spans beyond the block range so the WAL can be checkpointed and old segments removed.
- `STB-R13` Compaction only runs on non-overlapping aligned block ranges; blocks that cannot be compacted further stay as isolated persisted blocks.
- `STB-R14` Appending a sample identical in timestamp and value to an existing sample is a no-op, while the same timestamp carrying a different value is rejected as a duplicate.
- `STB-R15` The server exposes self-monitoring metrics for scrape, rule evaluation and TSDB internals alongside liveness and readiness endpoints.

**Stories:**
- `STB-UC01` [P1] Server stores scraped samples durably across restarts (STB-R04, STB-R12)
  - Given appended samples, when the process restarts, then WAL replay restores the same series and samples into the head
  - Given head data older than the block range, when compaction runs, then head memory is truncated and a persisted block covers the range
- `STB-UC02` [P1] Operator controls how long data is kept (STB-R01, STB-R02, STB-R03)
  - Given no retention flags, when the server runs, then samples older than 15 days are eventually deleted
  - Given both a byte limit and a disk percentage, when enforcement evaluates, then the percentage limit takes precedence
- `STB-UC03` [P2] Operator deletes a mis-scraped series and reclaims space (STB-R07, STB-R08)
  - Given admin enabled, when delete_series is called with a match[] and time range, then tombstones hide matching samples from queries
  - Given tombstones written, when clean_tombstones runs, then the deleted sample data is physically removed
  - Given admin disabled, when delete_series is called, then the request fails as unavailable
- `STB-UC04` [P2] Out-of-order and exemplar ingestion respects configured bounds (STB-R05, STB-R06, STB-R10)
  - Given the default zero out-of-order window, when a sample arrives with a timestamp before the latest in-order sample, then it is rejected
  - Given exemplar storage enabled with a max count, when more exemplars arrive than the cap, then the oldest exemplars are evicted
- `STB-UC05` [P3] Operator takes a consistent snapshot for backup or migration (STB-R09)
  - Given a running server, when the snapshot endpoint is called, then a new snapshot directory contains the persisted blocks
  - Given skip_head true, when the snapshot is created, then head data is excluded from the snapshot

## rules (RUL) - Rule groups loaded from files, recording rules that precompute series, alerting rules with pending/firing lifecycle, and the ALERTS and ALERTS_FOR_STATE self-metrics.
- **RuleGroup**: name, interval, rules, evaluation_time, last_evaluation
- **RecordingRule**: name, record, expr, labels, health, last_error
- **AlertingRule**: name, expr, for_duration, keep_firing_for, labels, annotations, health, last_error
- **Alert**: labels, annotations, state, active_at, value, keep_firing_since
- States Alert: inactive -> pending -> firing | inactive
- States RuleGroup: loaded -> evaluating -> degraded | reloaded
- `RUL-R01` A rule group evaluates all its rules sequentially at its own interval, which defaults to the server evaluation interval when not set.
- `RUL-R02` A recording rule writes every result sample as a new time series named by its record field, merged with the rule's configured labels.
- `RUL-R03` An alerting rule turns each vector element of its expression into an alert carrying alertname equal to the rule name plus expanded label and annotation templates.
- `RUL-R04` An alert stays inactive until its expression returns a matching element, then becomes pending until it has been continuously true for the for duration.
- `RUL-R05` An alert transitions from pending to firing only after the for duration has elapsed; if the expression stops matching earlier it returns to inactive.
- `RUL-R06` With keep_firing_for set, a firing alert remains firing for that duration after its expression stops matching before resolving.
- `RUL-R07` Each active alert instance is published as an ALERTS series with value 1 and state label, plus an ALERTS_FOR_STATE series carrying the activation timestamp.
- `RUL-R08` A rule evaluation failure marks that rule's health as error and records last_error without aborting evaluation of the remaining rules in the group.
- `RUL-R09` Duplicate alert label sets produced by one evaluation of a rule are rejected with a duplicate alert label set error.
- `RUL-R10` Rule files are re-parsed on configuration reload; groups that disappear are stopped and restored groups resume from their last state.
- `RUL-R11` Alert and annotation template expansion failures are rendered as an error-expansion placeholder in the label value instead of failing the evaluation.
- `RUL-R12` A group whose rules depend on series produced by earlier rules in the same group sees them only from the next evaluation, since evaluations are sequential.
- `RUL-R13` When a rule stops returning a series it returned in the previous evaluation, a staleness marker is appended for that series.

**Stories:**
- `RUL-UC01` [P1] Operator precomputes an expensive query as a recording rule (RUL-R01, RUL-R02)
  - Given a recording rule with a record name, when its group evaluates, then a new series named by record exists with the rule labels attached
  - Given a group interval of 30s, when the global interval is 1m, then the group evaluates every 30s
- `RUL-UC02` [P1] Alerting rule fires only after sustained condition (RUL-R03, RUL-R04, RUL-R05, RUL-R06)
  - Given an alert with for 5m, when the expression matches for only 2m then stops, then the alert returns to inactive without firing
  - Given the expression matches for 5m continuously, when the next evaluation runs, then the alert becomes firing and ALERTS reports value 1
  - Given keep_firing_for 10m and the expression stops matching, when 5m elapse, then the alert is still firing
- `RUL-UC03` [P2] Operations inspect alert lifecycle self-metrics (RUL-R07, RUL-R08)
  - Given a pending alert, when ALERTS_FOR_STATE is queried, then it returns the timestamp when the alert first became active
  - Given a rule whose expression errors, when evaluation runs, then the rule health shows error and last_error while sibling rules still evaluate
- `RUL-UC04` [P2] Operator reloads rules without losing alert state (RUL-R10)
  - Given a firing alert, when the config is reloaded with the same rule files, then the alert keeps its active_at timestamp
  - Given a rule removed from the files, when reload completes, then that rule stops evaluating and its alerts resolve
- `RUL-UC05` [P3] Alert label templating handles missing fields gracefully (RUL-R03, RUL-R11)
  - Given an annotation referencing an absent label, when the alert is created, then the annotation contains an error-expansion placeholder

## remote (REM) - Remote write queueing with WAL durability and retries, remote read proxying, metadata shipping and the federation endpoint that exposes the most recent samples of selected series.
- **RemoteWriteConfig**: url, remote_timeout, write_relabel_configs, queue_config, protobuf_message, mode, send_exemplars, send_native_histograms, headers, name
- **RemoteReadConfig**: url, required_matchers, read_recent, remote_timeout
- **WriteQueue**: shards, capacity, pending_samples, highest_timestamp, retry_state
- **RemoteWriteRequest**: timeseries, exemplars, metadata
- States WriteQueue: running -> backing_off -> drained | stopped
- States RemoteWriteRequest: queued -> batched -> sent | retried | dropped
- `REM-R01` Every remote_write config requires a non-empty url, and every remote_read config likewise requires at least one url.
- `REM-R02` Samples pass through write_relabel_configs before enqueue; samples dropped by relabeling are never sent to the remote endpoint.
- `REM-R03` Global external_labels are merged into every series sent through remote write, and a series label already present on the series takes precedence over the external label of the same name.
- `REM-R04` Enqueued samples are persisted to a local WAL so a restart can resume sending instead of losing the backlog.
- `REM-R05` The send queue splits samples into batches of at most 2000 samples by default and spreads them across up to 50 shards sized by observed send rate.
- `REM-R06` Failed sends retry with exponential backoff starting near 5 milliseconds and capped at the configured max backoff, defaulting to 5 seconds.
- `REM-R07` A sample older than the configured sample_age_limit is dropped before sending instead of being retried forever.
- `REM-R08` Metric metadata is shipped to the remote endpoint on a send interval defaulting to 1 minute, capped at 2000 metadata entries per send.
- `REM-R09` Remote write 2.0 modes such as stateless require native histograms to be enabled and forbid the NHCB-to-classic conversion flag.
- `REM-R10` A remote_read config forwards queries to its configured endpoints and can restrict them with required_matchers that are ANDed into every query.
- `REM-R11` The federation endpoint requires at least one match[] selector and returns only the most recent sample of each matching series within the lookback delta.
- `REM-R12` In agent mode remote_read and rule_files are rejected at config load while remote_write remains permitted.

**Stories:**
- `REM-UC01` [P1] Operator forwards all samples to a remote TSDB reliably (REM-R01, REM-R02, REM-R04, REM-R05, REM-R06)
  - Given a remote_write url, when samples are appended locally, then relabeled samples are batched and sent to the endpoint
  - Given the endpoint is down, when sends fail, then samples stay queued in the WAL and retry with capped backoff
  - Given the process restarts with a backlog, when the queue initializes, then pending WAL samples resume sending
- `REM-UC02` [P2] Remote endpoint receives consistent external labels (REM-R03)
  - Given external_labels region=us-east, when a sample is sent, then the series carries region=us-east unless the series already defines it
- `REM-UC03` [P2] Downstream Prometheus queries this server's data through federation or remote read (REM-R10, REM-R11)
  - Given a federation request with match[]={job="api"}, when the handler runs, then only the newest sample per matching series is returned
  - Given a federation request without match[], when it is parsed, then the request fails as bad data
  - Given a remote_read endpoint with required_matchers, when a query arrives, then the matchers are injected into the query sent upstream
- `REM-UC04` [P3] Operator runs Prometheus in agent mode forwarding only (REM-R12)
  - Given agent mode with a remote_write config, when the config loads, then startup succeeds
  - Given agent mode with remote_read or rule_files configured, when the config loads, then loading fails naming the forbidden field
- `REM-UC05` [P3] Stale backlog is shed instead of flooding a recovered endpoint (REM-R07, REM-R08)
  - Given sample_age_limit configured, when queued samples exceed the age, then they are dropped and counted before sending
  - Given metadata enabled, when the send interval elapses, then up to 2000 metadata entries are shipped

## Non-functional
- `NF01` Queries only see samples within a configurable lookback delta, defaulting to 5 minutes, after which a series is reported stale.
- `NF02` The TSDB persists samples in 2-hour aligned blocks by default and compacts overlapping ranges into larger blocks bounded by a maximum block duration.
- `NF03` Remote write batches at most 2000 samples per request by default and retries failed sends with exponential backoff capped at 5 seconds.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream prometheus/prometheus at commit 646552db48a98789cc54f85709b3fa9aebbf1631 on branch main.
- `A02` Coverage targets the server (non-agent) mode; agent-mode restrictions are recorded where they change configuration validity.
- `A03` PromQL grammar, parser functions and query engine internals are out of scope; only the rule-evaluation contract is described.

## Constraints
- **team**: Prometheus upstream community; CNCF graduated project, Apache-2.0
- **deadline**: na: ongoing CNCF project with continuous releases
- **budget_monthly**: na: open-source single-binary server; remote storage is optional self-hosting
- **infra_allowed**: ['single Go binary with local TSDB on filesystem storage', 'optional remote-write and remote-read endpoints to external TSDBs', 'optional Alertmanager for alert notification delivery', 'federation endpoint so other Prometheus servers can scrape this one', 'service discovery providers (DNS, file, HTTP, cloud APIs) for scrape targets']
- **infra_forbidden**: ['mandatory external metadata database', 'mandatory clustering or consensus layer in the server', 'mandatory multi-tenant control plane']

## Technical plan
- **language**: Go single binary (prometheus server mode)
- **ingestion**: pull-based scraping with service discovery providers and relabeling
- **storage**: local TSDB: head block, WAL segments, 2-hour persisted blocks, compaction and tombstones
- **evaluation**: in-process PromQL rule engine for recording and alerting rules
- **api**: HTTP API for queries, remote write/read, admin, federation and self-metrics
- `D01` Pull metrics from instrumented targets on a configured schedule instead of accepting pushes
  - because: operators control which targets are scraped via ScrapeConfig and service discovery; target health and staleness are observable
  - rejected: push-only ingestion where targets send metrics to the server
  - accepted_loss: the server must reach every target and cannot ingest behind firewalls without federation or remote write
  - revisit_when: ephemeral or NATted targets make pull scraping impractical
- `D02` Store all samples in a local TSDB (head block, WAL, persisted blocks) with no mandatory external database
  - because: NF02 fixes the block layout and constraints.infra_forbidden rules out a mandatory external metadata database
  - rejected: backing the server with an external SQL or NoSQL store for samples
  - accepted_loss: scaling beyond one node requires federation or remote write to a separate TSDB
  - revisit_when: a clustering extension becomes part of the server itself
- `D03` Evaluate PromQL recording and alerting rules in-process, emitting ALERTS and ALERTS_FOR_STATE series
  - because: NF01 lookback-delta semantics make rule evaluation identical to ad-hoc queries; alert state is queryable like any series
  - rejected: delegating rule evaluation to an external rule engine
  - accepted_loss: rule evaluation shares the server's CPU and memory budget with scraping and queries
  - revisit_when: rule load grows enough to need isolated evaluators
- `D04` Buffer remote-write samples in a bounded in-memory queue with exponential backoff capped at 5 seconds
  - because: NF03 bounds request size and retry delay so a failing remote endpoint cannot stall ingestion
  - rejected: synchronous remote writes on the scrape path or unbounded retry queues
  - accepted_loss: a long remote outage drops samples once queue capacity is exhausted
  - revisit_when: durability guarantees for remote forwarding are required
- `D05` Mark disappeared series stale explicitly between scrapes instead of silently keeping last values
  - because: NF01 lookback delta bounds how long stale samples remain queryable; explicit staleness keeps query semantics honest
  - rejected: relying only on lookback expiry without stale markers
  - accepted_loss: every series disappearance writes a tombstone-like stale sample
  - revisit_when: query engines adopt a different staleness model

## Data model
- **ScrapeConfig**: job_name, scrape_interval, scrape_timeout, honor_labels, honor_timestamps, track_timestamps_staleness, sample_limit, target_limit, label_limit, body_size_limit, relabel_configs, metric_relabel_configs, service_discovery_configs, static_configs
  - job_name -> Target (one-to-many)
  - service_discovery_configs -> ServiceDiscoveryProvider (one-to-many)
- **Target**: job, instance, discovered_labels, labels, health, last_error, last_scrape, scrape_duration_seconds, scrape_samples_scraped
  - job -> ScrapeConfig (many-to-one)
- **ServiceDiscoveryProvider**: provider_type, refresh_interval, target_groups
- **HeadBlock**: min_time, max_time, series_count, chunk_count, wal_position
- **PersistedBlock**: ulid, min_time, max_time, size_bytes, compaction_level, tombstones
- **Series**: labels_hash, ref, chunk_refs
  - chunk_refs -> HeadBlock (many-to-one)
- **Sample**: series_ref, timestamp, value, histogram
  - series_ref -> Series (many-to-one)
- **Tombstone**: series_ref, mint, maxt
  - series_ref -> Series (many-to-one)
- **Exemplar**: series_ref, labels, value, timestamp
  - series_ref -> Series (many-to-one)
- **WALSegment**: index, size_bytes, checksum
- **RuleGroup**: name, interval, rules, evaluation_time, last_evaluation
  - rules -> RecordingRule (one-to-many)
  - rules -> AlertingRule (one-to-many)
- **RecordingRule**: name, record, expr, labels, health, last_error
- **AlertingRule**: name, expr, for_duration, keep_firing_for, labels, annotations, health, last_error
  - expr -> Alert (one-to-many)
- **Alert**: labels, annotations, state, active_at, value, keep_firing_since
- **RemoteWriteConfig**: url, remote_timeout, write_relabel_configs, queue_config, protobuf_message, mode, send_exemplars, send_native_histograms, headers, name
  - queue_config -> WriteQueue (one-to-one)
- **RemoteReadConfig**: url, required_matchers, read_recent, remote_timeout
- **WriteQueue**: shards, capacity, pending_samples, highest_timestamp, retry_state
- **RemoteWriteRequest**: timeseries, exemplars, metadata
  - retry_state -> WriteQueue (many-to-one)

## Contracts
- Contract `scrape_targets` [job] scraping -> storage (SCR-R01, SCR-R05, SCR-R09, SCR-R12)
  - idempotency: each scrape interval re-reads targets; duplicate samples within a scrape are deduplicated by timestamp
  - on_failure: failed scrapes mark the target unhealthy, record last_error and leave previous samples queryable until staleness
- Contract `rule_evaluation` [job] rules -> Alertmanager (RUL-R01, RUL-R04, RUL-R07, RUL-R10)
  - idempotency: rule groups evaluate on their interval; ALERTS series are overwritten each evaluation
  - on_failure: a failing rule marks health=error with last_error and keeps the previous alert state until the next evaluation
- Contract `remote_write_forwarding` [queue] storage -> remote storage endpoints (Thanos Receive, Mimir, Cortex, etc.) (REM-R03, REM-R05, REM-R07, REM-R10)
  - idempotency: samples are deduplicated downstream by series labels and timestamp
  - on_failure: failed sends retry with exponential backoff capped at 5s; queue overflow drops the oldest pending samples
- Contract `remote_read_query` [http] remote -> remote storage endpoints (Thanos Receive, Mimir, Cortex, etc.) (REM-R11, REM-R12)
- Contract `federation_endpoint` [http] remote -> federating Prometheus servers (REM-R09)

---
Gate status: OK
