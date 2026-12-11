# Spec (generated; do not edit)

**Self-hosted uptime monitoring where operators configure monitors that heartbeat continuously, alert on state changes and publish public status pages.**  (size M)

**Users:** operator: Logged-in user who configures monitors, notifications, maintenance windows and status pages; visitor: Anonymous viewer of public status pages; monitor_engine: Per-monitor heartbeat loop that executes checks, records heartbeats and triggers alerts; push_client: External script that pushes heartbeats into push-type monitors

**Scope:** monitor heartbeat execution, retries, pending or down or up state machine and upside-down inversion; notification triggering on important beats, resend intervals and maintenance suppression; public status pages, incidents, monitor groups and heartbeat data retention

**Out of scope:** user authentication, two-factor setup and API keys; individual monitor-type protocol implementations such as docker, kafka or radius probes; notification provider-specific message formatting and delivery internals; prometheus metrics exposure and cloudflared tunneling; the Vue admin UI rendering and localization

## monitors (MON) - Monitor configuration, heartbeat execution loop, retry and state machine semantics, upside-down mode and push-type monitors.
- **Monitor**: id, name, type, interval, retryInterval, timeout, maxretries, resendInterval, upsideDown, active, pushToken, url, created_at
- **Heartbeat**: id, monitor_id, time, status, msg, duration, important, retries, downCount
- States Heartbeat: UP -> PENDING -> DOWN | MAINTENANCE (values 1, 2, 0, 3)
- `MON-R01` Heartbeat status is encoded as integer 0 for down, 1 for up, 2 for pending and 3 for maintenance.
- `MON-R02` When a check fails and maxretries is positive and the retry counter is below maxretries, the beat is recorded as pending and the counter increments; otherwise the beat is down while the counter keeps incrementing.
- `MON-R03` Retry counters persist across beats by reloading the previous heartbeat retries value, and a successful beat resets retries to zero.
- `MON-R04` JSON-query failures are never retried: a failing json path evaluation marks the monitor down immediately with retries reset.
- `MON-R05` A beat is important on the first beat ever or when the status transition is one of up-to-down, pending-to-down, down-to-up, or any transition into or out of maintenance; pending transitions alone are never important.
- `MON-R06` Notifications are sent only for important beats, except that beats caused by or ending maintenance suppress notification even when important.
- `MON-R07` While a monitor stays down and resendInterval is positive, the notification is re-sent every time downCount reaches resendInterval beats, then the counter resets.
- `MON-R08` Push monitors expect a client heartbeat within the configured interval plus a one-second clock-skew buffer; a missing push produces a down beat whose duration is the elapsed seconds since the last beat.
- `MON-R09` Successful push beats are not duplicated in storage: the push monitor reschedules without inserting a new heartbeat row for in-window pushes.
- `MON-R10` Upside-down mode flips up and down semantics so an reachable service means the monitor reads down.
- `MON-R11` When timeout is zero or unset it defaults at runtime to 80 percent of the check interval.
- `MON-R12` In demo mode the beat interval is forced to at least 20 seconds.
- `MON-R13` When domain expiry notification is enabled, non-maintenance beats trigger an expiry check that can dispatch notifications to the monitor notification list.
- `MON-R14` Monitors can be grouped through monitor_group rows and a group monitor aggregates its children, with recursive child resolution.

**Stories:**
- `MON-UC01` [P1] HTTP monitor flaps through pending into down (MON-R02, MON-R03, MON-R05, MON-R06)
  - Given maxretries 2, when the first check fails, then the heartbeat is pending and no notification is sent
  - Given the third consecutive failure, when the beat is recorded, then status is down, the beat is important and notifications fire
- `MON-UC02` [P1] Push client misses its window (MON-R08, MON-R09)
  - Given a push monitor with interval 60 seconds, when no push arrives within 61 seconds, then a down beat is recorded
  - Given pushes arriving every 30 seconds, when beats execute, then no duplicate up rows accumulate
- `MON-UC03` [P2] Monitor stays down for hours with resend configured (MON-R07)
  - Given resendInterval 10, when ten further down beats pass, then the alert is re-sent exactly once per ten beats

## status_pages (STP) - Public status pages keyed by slug, monitor group composition, incidents and caching behavior.
- **StatusPage**: id, slug, title, description, icon, published, showTags, custom_css, created_at
- **Incident**: id, status_page_id, title, content, style, pin, active, created_date, last_updated_date
- **MonitorGroup**: monitor_id, group_id
- States Incident: active -> resolved(inactive)
- States StatusPage: draft -> published
- `STP-R01` Status pages are publicly addressable by unique slug, and the slug index.html is normalized to default.
- `STP-R02` Resolving an incident sets active false and pin false and stamps the resolution time.
- `STP-R03` Public status page payloads expose monitor groups with tags only when the page enables showTags, and certificate expiry only when configured.
- `STP-R04` Status page responses are cached and the cache is cleared whenever any monitor records an important heartbeat.
- `STP-R05` Each status page exposes an RSS feed built from its public URL.
- `STP-R06` Incidents render with a style, pinned ordering flag and active flag in their public JSON.
- `STP-R07` Status pages are composed of monitor groups referencing existing monitors, and groups may be nested recursively.
- `STP-R08` A monitor deletion cascades away from status page groups without deleting the status page itself.
- `STP-R09` Public status page responses never include private monitor configuration such as push tokens or credentials.
- `STP-R10` Maintenance windows can be attached to status pages through the maintenance_status_page join table so visitors see scheduled maintenance.

**Stories:**
- `STP-UC01` [P1] Visitor opens the default status page (STP-R01, STP-R03, STP-R04)
  - Given the default page exists, when a visitor requests slug index.html, then the default page is rendered
  - Given a monitor just went down, when the page is reloaded, then the cache was cleared and the new state is visible
- `STP-UC02` [P1] Operator posts and resolves an incident (STP-R02, STP-R06)
  - Given an active pinned incident, when the operator resolves it, then active and pin become false with an updated timestamp
- `STP-UC03` [P2] Visitor subscribes to incident updates (STP-R05)
  - Given a published status page, when the visitor fetches its RSS endpoint, then a feed URL derived from the public page URL is served

## maintenance (MNT) - Maintenance windows, their effect on heartbeat status and notification suppression, plus heartbeat data retention.
- **Maintenance**: id, title, description, strategy, active, user_id, created_at
- **MaintenanceTimeslot**: id, maintenance_id, start_date, end_date
- **MonitorMaintenance**: maintenance_id, monitor_id
- States Maintenance: scheduled -> active -> ended
- `MNT-R01` During an active maintenance window covering a monitor, beats are recorded with status maintenance and message monitor-under-maintenance instead of executing normal state evaluation.
- `MNT-R02` Notifications are suppressed for beats entering or leaving maintenance even though those transitions count as important for state tracking.
- `MNT-R03` Transitions from up or down into maintenance and back out are important beats that clear caches and refresh dashboards.
- `MNT-R04` Maintenance timeslots are indexed by maintenance, start and end date so the active-window lookup is time-based per monitor.
- `MNT-R05` Monitors are attached to maintenance windows through the monitor_maintenance join table and status pages through maintenance_status_page.
- `MNT-R06` Heartbeat rows and daily statistics older than keepDataPeriodDays are deleted by a daily job whose default period is 365 days.
- `MNT-R07` Setting the retention period below 1 day disables heartbeat deletion entirely, and an unparseable stored value is reset to the 365-day default.
- `MNT-R08` After important beats, the dashboard maintenance list is pushed to connected clients.

**Stories:**
- `MNT-UC01` [P1] A database upgrade window suppresses alerts (MNT-R01, MNT-R02, MNT-R03)
  - Given a monitor inside an active window, when the underlying service dies, then beats record maintenance status and no notifications are sent
  - Given the window ends while the service is still dead, when the next beat runs, then the transition out of maintenance is important
- `MNT-UC02` [P2] Old heartbeats are vacuumed (MNT-R06, MNT-R07)
  - Given default settings, when the daily job runs, then heartbeats older than 365 days are deleted
  - Given retention set to 0, when the job runs, then no rows are deleted

## Non-functional
- `NF01` Each monitor schedules its own beat loop with per-check timeout of 80 percent of the interval when no explicit timeout is configured, keeping checks self-healing after errors.
- `NF02` Heartbeat rows and daily stats older than the configured retention period are deleted by a scheduled job; retention defaults to 365 days and values below 1 day disable deletion.
- `NF03` Important heartbeats clear the status-page response cache so public pages reflect state changes immediately.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d8e08ff on master; coverage is partial and limited to the stated focus.

## Constraints
- **team**: na: upstream is a volunteer-driven project; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: single-container self-hosted deployment, no paid services required
- **infra_allowed**: ['single Node.js process serving HTTP and WebSocket on port 3001', 'SQLite database file under a mounted data volume', 'outbound network access to monitored endpoints and notification providers']
- **infra_forbidden**: ['managed Kubernetes or cluster orchestration as a requirement', 'external managed database services', 'message brokers or job queues']

## Technical plan
- **runtime**: Node.js LTS single process (server/ + Vue frontend build)
- **backend**: Express HTTP/Socket.IO API with RedBean-node ORM on SQLite, Knex migrations
- **frontend**: Vue 3 SPA built with Vite, served as static assets
- **database**: SQLite file under /app/data (docker volume)
- **scheduling**: in-process per-monitor heartbeat timers, no external queue
- `D01` Single-process Node.js server with embedded SQLite instead of a multi-service split
  - because: Self-hosted installs must run as one container with zero external dependencies; constraints forbid managed databases and brokers
  - rejected: Separate API/worker services with Postgres and Redis
  - accepted_loss: No horizontal scaling; one SQLite writer
  - revisit_when: Deployments need more than one replica or concurrent write throughput beyond SQLite
- `D02` Each monitor owns an in-process setTimeout heartbeat loop rather than a centralized cron or queue
  - because: NF01 requires per-check timeout of 80 percent of interval and self-healing after errors; per-monitor loops make retries local state
  - rejected: Centralized scheduler dispatching checks to workers
  - accepted_loss: Timer drift and one event loop shared by all monitors
  - revisit_when: An instance must schedule thousands of monitors with sub-second precision
- `D03` Integer-encoded heartbeat statuses (0 down, 1 up, 2 pending, 3 maintenance) with explicit important-beat transitions
  - because: Notification and resend semantics derive from transition types, not levels; MON-R05 encodes this directly
  - rejected: Boolean up/down status with separate notification flags
  - accepted_loss: Pending and maintenance states are invisible to naive status consumers
  - revisit_when: A public API contract requires richer status enums
- `D04` Public status pages served from the same process with response caching cleared on important beats
  - because: NF03 requires immediate reflection of state changes without hammering the database on every page view
  - rejected: Pre-rendered static pages or a separate status service
  - accepted_loss: Cache invalidation couples status pages to the heartbeat write path
  - revisit_when: Status pages need CDN-scale traffic isolation

## Data model
- **Monitor**: id: integer pk, name: string, type: enum, interval: integer seconds, retryInterval: integer seconds, timeout: integer seconds, maxretries: integer, resendInterval: integer, upsideDown: boolean, active: boolean, pushToken: string, url: string, created_at: timestamp
  - monitor_id -> Heartbeat (one-to-many)
  - monitor_id -> MonitorMaintenance (one-to-many)
  - monitor_id -> MonitorGroup (one-to-many)
- **Heartbeat**: id: integer pk, monitor_id: fk Monitor, time: timestamp, status: integer 0-3, msg: string, duration: float seconds, important: boolean, retries: integer, downCount: integer
  - monitor_id -> Monitor (many-to-one)
- **Maintenance**: id: integer pk, title: string, description: string, strategy: enum, active: boolean, user_id: fk user, created_at: timestamp
  - maintenance_id -> MaintenanceTimeslot (one-to-many)
  - maintenance_id -> MonitorMaintenance (one-to-many)
- **MaintenanceTimeslot**: id: integer pk, maintenance_id: fk Maintenance, start_date: timestamp, end_date: timestamp
  - maintenance_id -> Maintenance (many-to-one)
- **MonitorMaintenance**: maintenance_id: fk Maintenance, monitor_id: fk Monitor
  - maintenance_id -> Maintenance (many-to-one)
  - monitor_id -> Monitor (many-to-one)
- **StatusPage**: id: integer pk, slug: string unique, title: string, description: string, icon: string, published: boolean, showTags: boolean, custom_css: string, created_at: timestamp
  - status_page_id -> Incident (one-to-many)
  - group_id -> MonitorGroup (one-to-many)
- **Incident**: id: integer pk, status_page_id: fk StatusPage, title: string, content: string, style: enum, pin: boolean, active: boolean, created_date: timestamp, last_updated_date: timestamp
  - status_page_id -> StatusPage (many-to-one)
- **MonitorGroup**: monitor_id: fk Monitor, group_id: fk StatusPage group, send_url: string, custom_url: string, weight: integer
  - monitor_id -> Monitor (many-to-one)
  - group_id -> StatusPage (many-to-one)

## Contracts
- Contract `heartbeat_loop` [job] monitors -> monitors -> status_pages (MON-R02, MON-R03, MON-R05, MON-R08, MON-R09)
  - idempotency: beats are append-only; push beats inside the skew window are deduplicated per MON-R09
  - on_failure: failed checks retry per MON-R02/MON-R03 and end down; json-query failures skip retries per MON-R04
- Contract `push_heartbeat_endpoint` [http] push_clients -> monitors (MON-R08, MON-R09)
  - idempotency: in-window pushes do not insert duplicate heartbeat rows (MON-R09)
- Contract `notification_dispatch` [event] monitors -> notification_providers (MON-R06, MON-R07, MON-R13)
  - idempotency: resend is counted in downCount beats so repeated sends are spaced by resendInterval (MON-R07)
  - on_failure: provider delivery errors are logged per provider config; the beat itself is already recorded
- Contract `status_page_public_api` [http] status_page_visitors -> status_pages (STP-R01, STP-R03, STP-R04, STP-R09)
  - idempotency: GET responses are cached and invalidated on important beats (STP-R04)
- Contract `maintenance_window_api` [http] operator -> maintenance (MNT-R01, MNT-R02, MNT-R03)
  - idempotency: na: maintenance CRUD is operator-driven; timeslots are replaced as a set

---
Gate status: OK
