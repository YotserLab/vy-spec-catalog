# Spec (generated; do not edit)

**Real-time host and service monitoring agent that collects metrics, stores them in tiers, evaluates alarms and detects anomalies.**  (size L)

**Users:** observer: Dashboard or API consumer who reads charts, contexts, data points and alarm states without changing configuration; troubleshooter: Role allowed to view sensitive host data for diagnosis without full management rights; member: Authenticated low-privilege role with access to non-sensitive API data; manager: Operator who views sensitive data, tunes alarms, manages functions and streaming connections within granted access; admin: Server administrator who configures the agent, manages API tokens and approves privileged operations; child_agent: Remote netdata instance that streams its metrics to a parent agent using a per-host API key; parent_agent: Aggregating netdata instance that receives, authenticates and persists metrics streamed by child agents; collector_plugin: External collector process that emits chart and dimension definitions plus per-update values to the agent; alert_recipient: Role defined in alarm configuration (sysadmin, email group, webhook target) that receives alarm notifications

**Scope:** collector plugins: internal threads and external plugins.d processes emitting charts, dimensions and per-update values; metric model: charts identified by id/context/family, dimensions with id, name, algorithm and multiplier, host labels; tiered time-series storage with per-tier retention limits and consolidated contexts for queries; health.d alarm templates: matching by chart and host labels, lookup queries, warn/crit expressions, delay hysteresis and notification routing; machine-learning anomaly detection per dimension with trained models persisted in SQLite; parent-child streaming replication with API keys, negotiated compression, TLS and optional history backfill; HTTP API v1 for info, charts, contexts, data, alarms, functions, registry and management endpoints

**Out of scope:** netdata cloud account, agent management UI (ACLK) and commercial tier behaviors beyond local streaming; individual go.d collector module definitions for each monitored service; frontend dashboard rendering, claims and the Vue/React web client; exporting pipeline connectors detail (Prometheus, Graphite, Kafka) beyond the send contract; installer, packaging, systemd units and OS-specific packaging tooling; ML notebooks, claim definitions and the embedded ML training internals beyond the per-dimension detection contract

## collectors (COL) - Collector plugins declare charts and dimensions and push per-update values; internal collectors run as threads and external ones as plugins.d processes over a line protocol.
- **CollectorPlugin**: id, type (internal|external), config, enabled
- **Chart**: id, context, family, title, units, plugin, update_every
- **Dimension**: id, name, algorithm, multiplier, hidden
- States CollectorPlugin: configured -> running -> stopped | failed
- States Chart: declared -> collecting -> obsolete
- `COL-R01` Internal collectors run as threads inside the agent daemon while external collectors run as independent processes managed through plugins.d.
- `COL-R02` Every collection cycle emits chart definitions first and then dimension values inside begin/set/end blocks on each update tick.
- `COL-R03` A chart is uniquely identified within a host by its id, context, family and title, and declares its dimensions with id, name, algorithm and multiplier.
- `COL-R04` A collector may attach host labels to its charts and dimensions, and the same labels later drive alarm template matching.
- `COL-R05` External plugin output follows a strict line protocol; malformed or unknown lines are logged and skipped without aborting the collector.
- `COL-R06` A second definition of an already existing chart id updates the chart metadata instead of creating a duplicate.
- `COL-R07` A chart or dimension that stops receiving values for a configured number of update cycles is marked obsolete and stops producing data.
- `COL-R08` Setuid-root helper binaries used by privileged collectors are owned by root, group netdata, mode 4750, limiting execution to root and the netdata user.
- `COL-R09` Collector enablement is configuration driven; a disabled collector keeps its configuration but produces no charts or values.
- `COL-R10` Values are delivered at the collector's own update_every which may be slower than the global base interval but never faster.
- `COL-R11` Plugin collectors report their configuration through a status surface so the agent can show running, failed or disabled state per plugin.

**Stories:**
- `COL-UC01` [P1] Operator monitors host CPU through the built-in system collector (COL-R01, COL-R03, COL-R10)
  - Given the system.cpu chart is declared by an internal collector, when each update tick runs, then user, system, iowait and other dimensions emit values at the configured interval
  - Given a collector thread crashes, when the daemon health check runs, then the plugin state shows failed while other collectors keep collecting
- `COL-UC02` [P1] External service is monitored by a plugins.d collector process (COL-R01, COL-R02, COL-R05)
  - Given an enabled external collector, when the agent spawns it, then the process emits CHART/DIMENSION declarations followed by BEGIN/SET/END value blocks
  - Given a malformed line in the plugin output, when the agent parses it, then the line is logged and skipped and the stream continues
- `COL-UC03` [P2] Chart metadata evolves across agent restarts (COL-R06)
  - Given chart system.cpu already exists, when the collector re-declares it with new title or units, then the stored chart metadata is updated rather than duplicated
- `COL-UC04` [P3] Operator disables a noisy collector without deleting its config (COL-R09)
  - Given a disabled collector, when collection cycles run, then no charts or dimensions are produced for it while its config remains for re-enable

## storage (STO) - Tiered time-series database per host with configurable retention limits per tier, base update interval and consolidated contexts for aggregated queries.
- **RRDHOST**: id, hostname, update_every, db_mode, machine_guid
- **Tier**: index, update_every_iterations, retention_size, retention_time
- **Context**: id, name, family, units, queryable
- States Tier: collecting -> consolidated
- States Context: raw -> consolidated | hidden
- `STO-R01` The database mode selects ram, dbengine or none; none disables persistence while ram keeps data only in memory.
- `STO-R02` The base collection interval update_every accepts whole seconds in the 1 to 3600 range and values outside are clamped to the nearest bound.
- `STO-R03` Each storage tier has independent retention size and retention time limits, and a limit set to zero disables that limit for the tier.
- `STO-R04` Retention limits are enforced per tier as soft targets; actual disk usage may temporarily exceed the configured size before enforcement catches up.
- `STO-R05` Each tier above zero derives its granularity by multiplying the base update_every by the per-tier iteration factor, defaulting to 60 per tier.
- `STO-R06` Queries against a time range are served from the coarsest tier whose granularity still covers the window with acceptable resolution.
- `STO-R07` Raw dimensions are consolidated into named contexts per family with aggregation functions such as sum, average, min, max and count.
- `STO-R08` A context marked hidden is stored and queryable internally but excluded from default context listings.
- `STO-R09` All persisted data belongs to exactly one host; retention and queries never cross host boundaries.
- `STO-R10` Deleting or expiring tier data removes oldest-first and never rewrites newer samples.

**Stories:**
- `STO-UC01` [P1] Operator configures tiered retention for long-term metrics (STO-R03, STO-R04, STO-R05)
  - Given three tiers with retention time 14d, 3mo and 2y, when data ages past each limit, then older samples are deleted per tier while recent data stays at full resolution
  - Given a tier size limit reached, when enforcement runs, then the oldest data is trimmed even if usage temporarily exceeds the limit
- `STO-UC02` [P1] Dashboard queries aggregated CPU over 30 days (STO-R06, STO-R07)
  - Given 30 days of system.cpu data, when a context query runs, then the coarsest suitable tier serves consolidated points instead of per-second samples
- `STO-UC03` [P2] Operator reduces disk footprint with ram mode (STO-R01)
  - Given db = ram, when the agent restarts, then previously collected metrics are gone because nothing was persisted

## alarms (ALM) - Health alarms are instantiated from health.d templates matched by chart name and host labels, evaluated on an interval against stored metrics, with warn/crit expressions, delay hysteresis and role-based notification routing.
- **AlarmPrototype**: template, chart_pattern, host_labels, every, lookup, warn, crit, delay, recipient
- **AlarmInstance**: id, chart, dimension, status, last_status_change, value
- **AlarmLogEntry**: timestamp, host, chart, alarm, old_status, new_status
- States AlarmInstance: uninitialized -> clear -> raised -> warning -> critical | removed
- `ALM-R01` Alarm prototypes are declared in health.d configuration files using named templates that bind to a chart pattern and optional host labels.
- `ALM-R02` A prototype instantiates one alarm per matching chart instance only when both the chart name pattern and the host labels match.
- `ALM-R03` Each alarm evaluates on its own every interval by running its lookup query over recently stored metric values.
- `ALM-R04` warn and crit are expressions evaluated against the looked-up value, $this, and status-aware thresholds such as $WARNING and $CRITICAL.
- `ALM-R05` delay up and delay down parameters add hysteresis so the alarm must hold a candidate status for the delay before the transition is applied.
- `ALM-R06` The to field routes notifications to a recipient role defined in the notification configuration, and the special value silent suppresses delivery.
- `ALM-R07` Alarm statuses are uninitialized, clear, raised, warning, critical, undefined or removed, and every transition is appended to the persisted alarm log.
- `ALM-R08` Notification delivery happens through the alarm-notify script supporting e-mail, Slack, Discord, Telegram, PagerDuty, syslog, webhooks and other channels configured per recipient.
- `ALM-R09` The after parameter makes an alarm wait for a configured delay after chart creation before its first evaluation.
- `ALM-R10` Alarm prototypes can be redefined at runtime through dynamic configuration without restarting the agent.
- `ALM-R11` Alarms whose backing chart or dimension disappears transition to removed and stop evaluating.

**Stories:**
- `ALM-UC01` [P1] CPU utilization alarm warns the sysadmin role (ALM-R02, ALM-R03, ALM-R04, ALM-R05, ALM-R06)
  - Given system.cpu chart exists with matching host labels, when the 10min_cpu_usage prototype is loaded, then an alarm instance is created evaluating average CPU every minute
  - Given CPU exceeds the warn threshold for longer than the up delay, when evaluation runs, then the alarm transitions to warning and notifies the sysadmin role
  - Given CPU drops below threshold, when the down delay elapses, then the alarm returns to clear
- `ALM-UC02` [P2] Operator silences a noisy alarm (ALM-R06)
  - Given an alarm with to set to silent, when it fires, then its status still transitions and logs but no notification is delivered
  - Given the same alarm with a real recipient, when it fires, then the notification is routed to that role
- `ALM-UC03` [P2] Chart disappears while alarm active (ALM-R11)
  - Given an active alarm on a chart that is deleted, when the next evaluation cycle runs, then the alarm is marked removed and excluded from active listings

## anomaly-detection (MLD) - Per-dimension machine-learning anomaly detection that trains models on collected values, flags anomalous samples, persists models in SQLite and exposes detection status through the API.
- **MLModel**: dimension_id, chart, algorithm, trained_at, sample_count
- **AnomalyResult**: dimension_id, timestamp, value, anomalous, score
- States MLModel: collecting -> training -> ready | stale
- States AnomalyResult: normal -> anomalous -> normal
- `MLD-R01` Anomaly detection runs per dimension and only when ML is enabled for the host and the chart is marked ML-capable.
- `MLD-R02` A model requires a minimum number of collected samples before it can start flagging anomalies; until then values are reported as not anomalous.
- `MLD-R03` Each new collected value is scored against the dimension's trained model and marked anomalous when it falls outside the learned distribution.
- `MLD-R04` Trained models are persisted per dimension so detection survives agent restarts.
- `MLD-R05` Anomaly status is exposed per chart and per dimension through the API together with aggregate ML statistics for the host.
- `MLD-R06` When a dimension's value stream stops or its chart is deleted, its model and anomaly state are cleaned up.
- `MLD-R07` Children streaming to a parent can have their anomaly results replicated so the parent shows the child's detection state.

**Stories:**
- `MLD-UC01` [P1] Operator enables anomaly detection on a host (MLD-R01, MLD-R02, MLD-R03)
  - Given ML enabled and enough samples collected, when a value deviates from the learned pattern, then the dimension is flagged anomalous and visible via the API
  - Given fewer samples than the training minimum, when values arrive, then no anomaly is flagged
- `MLD-UC02` [P2] Detection survives restart (MLD-R04)
  - Given a trained model stored in SQLite, when the agent restarts, then anomaly detection resumes without retraining from scratch

## streaming (STR) - Parent-child metric streaming where child agents authenticate with per-host API keys, negotiate compression and TLS, send live metrics continuously and optionally replicate historical data.
- **StreamConfig**: destination_url, api_key, enabled, compression, ssl, replication_enabled, replication_period, replication_step
- **ChildConnection**: child_host, api_key_id, connected_at, status
- States ChildConnection: disconnected -> connecting -> connected -> reconnecting
- States StreamConfig: disabled -> enabled
- `STR-R01` A child agent connects to a parent over TCP or a Unix socket and authenticates with an API key scoped to its host.
- `STR-R02` The parent validates the API key on handshake and rejects connections whose key does not grant access to the claimed host.
- `STR-R03` Compression algorithm is negotiated during handshake among zstd, lz4, brotli and gzip based on both sides' supported list.
- `STR-R04` TLS encryption of the stream is optional and configured independently on parent and child with certificate verification settings.
- `STR-R05` Live metrics flow continuously from child to parent as soon as the connection is established and are stored in the parent's database for that child host.
- `STR-R06` Replication is optional per connection and re-sends historical metrics for a configurable period in steps of configurable granularity to fill parent gaps.
- `STR-R07` A parent may disable receiving metrics for a specific child while keeping the connection for configuration.
- `STR-R08` Streamed retention on the parent is enforced per tier and shared across all children, not per child.
- `STR-R09` Reconnection after a drop resumes live streaming; missed live data is only recovered through replication when enabled.

**Stories:**
- `STR-UC01` [P1] Child agent streams metrics to a central parent (STR-R01, STR-R02, STR-R05)
  - Given a valid API key for host child-1, when the child connects to the parent, then its charts and dimensions appear under that host and new values persist
  - Given an invalid or revoked API key, when the child attempts handshake, then the connection is rejected
- `STR-UC02` [P2] Parent backfills a week of history after child reconnect (STR-R06, STR-R09)
  - Given replication enabled with period 7d and step 10m, when the child reconnects, then historical points are re-sent at the configured granularity before live streaming resumes

## api (API) - HTTP API v1 exposing host info, charts, contexts, time-series data, alarms, functions, registry metadata and management endpoints as JSON, gated by user roles.
- **ApiToken**: token, user, role, permissions
- **ApiResponse**: status, content_type, cache_control
- States ApiResponse: ok -> error
- `API-R01` The v1 API serves JSON responses for endpoints including info, charts, contexts, data, alarms, alarm values, functions, registry and badge.
- `API-R02` Live data responses are marked not cacheable so dashboards always receive current values.
- `API-R03` Data queries accept a chart or context identifier plus after and before timestamps and a requested number of points.
- `API-R04` Data points are grouped and consolidated server-side so large windows return bounded point counts regardless of retention resolution.
- `API-R05` The functions endpoint executes built-in calculations such as percentiles and moving averages over stored metric data.
- `API-R06` Access is controlled by user roles admin, manager, troubleshooter, observer, member and billing resolved from bearer tokens or trusted proxy headers.
- `API-R07` Endpoints exposing sensitive host data require elevated roles; anonymous access is limited to non-sensitive endpoints.
- `API-R08` Alarm listing and counting endpoints filter by status values warning, critical, raised, clear, uninitialized and undefined.
- `API-R09` Management endpoints that mutate configuration or execute functions require an admin or manager role and reject lower roles.
- `API-R10` The badge endpoint renders a status image summarizing alarm counts for embedding in external dashboards.

**Stories:**
- `API-UC01` [P1] Dashboard fetches CPU chart data for the last hour (API-R01, API-R03, API-R04)
  - Given a valid observer token, when GET data for system.cpu with after=-1h and points=600 runs, then a JSON array of timestamped consolidated values is returned
  - Given the same request without authentication, when sensitive-data endpoints are hit, then access is denied
- `API-UC02` [P2] Admin executes a function over stored metrics (API-R05, API-R09)
  - Given an admin token, when a function request names a valid function and parameters, then the computed result is returned as JSON
  - Given an observer token, when the same function is requested, then the request is forbidden

## Non-functional
- `NF01` Metrics are collected at a base update_every clamped to the 1 to 3600 second range; every tier derives its granularity by multiplying per-tier iteration factors.
- `NF02` All time-series data is scoped per host; every chart, dimension and alarm instance belongs to exactly one RRDHOST.
- `NF03` Alarm evaluations run on their configured every interval and transitions are persisted to a per-host alarm log.
- `NF04` Streaming replication payloads are compressed with one negotiated algorithm (zstd, lz4, brotli or gzip) and optionally encrypted with TLS.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream netdata/netdata at commit 65606dfe354adba18b51ea42301477a039f0fc14 on branch master; coverage is partial.
- `A02` Alarm evaluation internals are described at the prototype/instance contract level; per-collector health.d files are examples, not enumerated.
- `A03` ML anomaly detection is described at the per-dimension model contract; the KDE algorithm internals and notebook flows are out of scope.
- `A04` The ACLK/cloud control plane is treated as an external system; only local agent behavior is specified.

## Constraints
- **team**: Upstream open-source project; spec describes extracted upstream behavior, not a product being built
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['c', 'go', 'sqlite', 'pthreads', 'unix-sockets']
- **infra_forbidden**: ['cloud-only-dependencies-required']

## Technical plan
- **agent**: C daemon running collector plugins with a Go orchestrator and API layer
- **storage**: per-tier RRD files scoped per host plus SQLite metadata and unix-socket IPC
- **api**: HTTP and WebSocket JSON API authenticated with bearer ApiToken
- **streaming**: compressed (zstd, lz4, brotli, gzip) optional TLS replication to a parent
- **alarms**: prototype templates instantiated per chart/dimension with a persisted per-host alarm log
- **anomaly**: local ML models per dimension for outlier scoring
- `D01` C collectors and storage core with Go orchestrator/API in one agent
  - because: constraints infra_allowed lists c, go, sqlite, pthreads and unix-sockets; one agent keeps footprint small
  - rejected: container-per-plugin deployment
  - accepted_loss: plugin crashes affect the agent until restarted
  - revisit_when: plugin isolation incidents become frequent
- `D02` Per-tier RRD storage with derived granularities
  - because: NF01 update_every is clamped 1-3600s and each tier multiplies per-tier iteration factors
  - rejected: single-resolution TSDB for all history
  - accepted_loss: fixed retention and granularity per tier
  - revisit_when: custom per-chart retention becomes a requirement
- `D03` All time-series scoped per host
  - because: NF02 every chart, dimension and alarm instance belongs to exactly one RRDHOST
  - rejected: multi-tenant shared database
  - accepted_loss: cross-host queries only via streaming replication
  - revisit_when: a centralized multi-host product direction emerges
- `D04` Local-first anomaly detection per dimension
  - because: MLD rules keep scoring on-node; constraints.infra_forbidden bans cloud-only dependencies
  - rejected: external ML service for scoring
  - accepted_loss: accuracy below large cloud models
  - revisit_when: false-positive rates prove unacceptable

## Data model
- **AlarmPrototype**: template, chart_pattern, host_labels, every, lookup, warn, crit, delay, recipient
  - template -> AlarmInstance (one-to-many)
- **AlarmInstance**: id, chart, dimension, status, last_status_change, value
  - chart -> Chart (many-to-one)
  - dimension -> Dimension (many-to-one)
- **AlarmLogEntry**: timestamp, host, chart, alarm, old_status, new_status
  - alarm -> AlarmInstance (many-to-one)
  - chart -> Chart (many-to-one)
- **MLModel**: dimension_id, chart, algorithm, trained_at, sample_count
  - dimension_id -> Dimension (many-to-one)
  - chart -> Chart (many-to-one)
- **AnomalyResult**: dimension_id, timestamp, value, anomalous, score
  - dimension_id -> Dimension (many-to-one)
- **ApiToken**: token, user, role, permissions
- **ApiResponse**: status, content_type, cache_control
- **CollectorPlugin**: id, type (internal|external), config, enabled
- **Chart**: id, context, family, title, units, plugin, update_every
  - plugin -> CollectorPlugin (many-to-one)
  - context -> Context (many-to-one)
  - chart -> Dimension (one-to-many)
- **Dimension**: id, name, algorithm, multiplier, hidden
  - id -> MLModel (one-to-many)
- **RRDHOST**: id, hostname, update_every, db_mode, machine_guid
  - tiers -> Tier (one-to-many)
- **Tier**: index, update_every_iterations, retention_size, retention_time
- **Context**: id, name, family, units, queryable
- **StreamConfig**: destination_url, api_key, enabled, compression, ssl, replication_enabled, replication_period, replication_step
- **ChildConnection**: child_host, api_key_id, connected_at, status
  - api_key_id -> StreamConfig (many-to-one)

## Contracts
- Contract `collect-metrics` [event] collectors -> storage (COL-R01, COL-R02, COL-R03, COL-R04, COL-R05, COL-R06, COL-R07, COL-R08, COL-R09, COL-R10, COL-R11, STO-R01, STO-R02, STO-R03, STO-R04, STO-R05, STO-R06, STO-R07, STO-R08, STO-R09, STO-R10)
  - idempotency: chart dimensions updated in place per collection cycle
  - on_failure: plugin failure logged; stale dimensions flagged until next successful run
- Contract `serve-api` [http] api -> web-clients -> prometheus-scrapers (API-R01, API-R02, API-R03, API-R04, API-R05, API-R06, API-R07, API-R08, API-R09, API-R10)
  - idempotency: read endpoints cacheable; token scopes gate access
  - on_failure: invalid token returns 401; busy agent sheds load per endpoint
- Contract `stream-to-parent` [queue] streaming -> parent-netdata (STR-R01, STR-R02, STR-R03, STR-R04, STR-R05, STR-R06, STR-R07, STR-R08, STR-R09)
  - idempotency: replication step checkpoints bound resumption
  - on_failure: connection loss resumes from last replication_step; compression negotiated per link
- Contract `fire-alarm` [event] alarms -> notification-services (ALM-R01, ALM-R02, ALM-R03, ALM-R04, ALM-R05, ALM-R06, ALM-R07, ALM-R08, ALM-R09, ALM-R10, ALM-R11)
  - idempotency: status transitions persisted to alarm log; delay/lookback suppress flapping
  - on_failure: failed notification logged; alarm state already persisted
- Contract `score-anomaly` [job] anomaly-detection -> alarms (MLD-R01, MLD-R02, MLD-R03, MLD-R04, MLD-R05, MLD-R06, MLD-R07, ALM-R07, ALM-R08)
  - idempotency: model retrained on new samples; score computed per dimension update
  - on_failure: model training failure keeps prior model; scoring skipped for that cycle

---
Gate status: OK
