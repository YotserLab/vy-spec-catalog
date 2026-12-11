# Spec (generated; do not edit)

**Lightweight web-based container log viewer that streams logs in real time from Docker, Swarm, Kubernetes or remote agents, with filtering, alerting and container actions.**  (size M)

**Users:** viewer: Authenticated or anonymous user who streams and reads container logs filtered by their configured label filters; operator: User holding the actions role who can start, stop, restart and remove containers and download logs; admin: User holding all roles who manages users, notification rules, dispatchers and instance settings; agent: Remote Dozzle instance exposing container logs, stats and actions to a managing server over gRPC; identity_provider: External OAuth/OIDC provider or trusted forward proxy that authenticates users on behalf of Dozzle

**Scope:** real-time log streaming over SSE for single, merged, labeled, grouped and host-wide container views; log filtering by regex search, inverse match, canonical levels, stdout/stderr and time windows, plus backfill for narrowing filters; container discovery and caching from Docker, Swarm, Kubernetes and remote agents with lifecycle events and resource stats; container actions (start, stop, restart, remove), image updates, host prune, swarm scale and exec/attach behind role gates; authentication providers: none, simple users.yml with JWT sessions, forward proxy headers, GitHub OAuth and generic OIDC; notification rules with expr expressions over logs, stats and events, webhook/environment dispatchers, cooldowns and YAML persistence; multi-host orchestration across server, swarm and k8s modes plus mutual-TLS agent connections

**Out of scope:** Vue frontend rendering, command palette, PWA, theming and i18n presentation; Dozzle Cloud account features, chat, cross-instance search and billing beyond local integration hooks; MCP server protocol details and its OAuth flow; self-update mechanics, release feed consumption and analytics beacon payloads; SQL-over-logs (DuckDB) and log histogram presentation internals; Kubernetes RBAC and Docker socket security hardening beyond what the extracted rules cover

## logs (LOG) - Live and historical container log access over SSE and batch endpoints with regex/level/time filters, automatic backfill for narrowing searches and safe HTML-escaped delivery.
- **LogEvent**: id, timestamp, stream (stdout|stderr), message, level, container_id, host
- **LogStream**: scope (container|containers|labels|group|host), filters, since, std_types
- States LogStream: connecting -> live -> closed
- `LOG-R01` Live log streaming uses Server-Sent Events and supports one container, several merged containers, a label set, a group, a host group or a whole host per connection.
- `LOG-R02` Every stream or fetch request must select at least one of stdout or stderr stream types or it is rejected.
- `LOG-R03` The filter parameter is a search expression matched case-insensitively when written all lowercase, inverse=true negates it, and levels selects canonical log levels; all filters combine conjunctively.
- `LOG-R04` The since parameter must be an RFC3339 timestamp and sets the lower bound for both the live tail and any backfill.
- `LOG-R05` A narrowing filter makes the live tail start now and triggers a backfill walk that fetches matching history down to since or the container start.
- `LOG-R06` Backfill fetches windows of up to 500 events by default, widening backwards in doubling steps until the requested minimum matches or the container start is reached, and keeps the newest limit matches oldest-first.
- `LOG-R07` Log message values are HTML-escaped before being written to the SSE stream or batch response.
- `LOG-R08` Container lifecycle events such as started and stopped are pushed on the same SSE stream as container-event messages.
- `LOG-R09` A container that starts while a stream is open and matches its scope is tailed automatically and announced with a container-started event.
- `LOG-R10` Batch log reads support plain text, JSONL and ZIP formats, and ZIP downloads require the download role when authentication is enabled.
- `LOG-R11` Log levels are guessed per line from JSON fields, bracketed single letters, syslog-style prefixes and numeric ranges, resolving ambiguous candidates by confidence.
- `LOG-R12` Search matches are wrapped in private-use marker characters in the response so the client can highlight them.

**Stories:**
- `LOG-UC01` [P1] Viewer watches a container's live logs (LOG-R01, LOG-R02, LOG-R07)
  - Given a running container, when the viewer opens its log stream with stdout selected, then new log lines arrive over SSE as they are produced
  - Given a request without stdout or stderr, when it reaches the server, then it is rejected as bad request
- `LOG-UC02` [P1] Viewer searches errors in recent history (LOG-R03, LOG-R05, LOG-R06)
  - Given a filter for ERROR over the last hour, when the stream opens, then matching historical lines are backfilled and delivered oldest-first up to the limit
  - Given no matches in the fetched window, when the window widens backwards, then older windows are fetched until minimum matches or container start
- `LOG-UC03` [P2] Viewer downloads logs as ZIP (LOG-R10)
  - Given an operator with the download role, when they request format=zip, then a ZIP archive of the filtered logs is returned
  - Given a user without the download role and auth enabled, when they request ZIP, then the request is forbidden

## containers (CNT) - Container discovery and caching per host from Docker, Swarm, Kubernetes or remote agents, fed by engine event streams with immutable entries, stats collection and label-based filtering.
- **Container**: id, name, image, state, health, host, labels, stats, group
- **Host**: id, name, mode (server|swarm|k8s|agent), available
- **ContainerStat**: cpu, memory, network_rx, network_tx, timestamp
- States Container: created -> running -> exited -> removed
- States Host: connected -> degraded -> unavailable
- `CNT-R01` Dozzle supports Docker standalone, Docker Swarm, Kubernetes and remote gRPC agents as container sources.
- `CNT-R02` Each host keeps a container cache fed by the engine event stream; events missed during disconnects are recovered by a full list refresh on reconnect.
- `CNT-R03` Store entries are immutable; every change stores a new container value so concurrent refreshes and inspects can detect which write is newest.
- `CNT-R04` CPU and memory stats are collected lazily only while subscribers exist and are broadcast together with lifecycle events.
- `CNT-R05` Container listings honor the host's configured label filters so only matching containers are ever visible.
- `CNT-R06` Grouped views derive from container labels such as stack namespace or swarm service name.
- `CNT-R07` Inspect endpoints expose container details plus per-network and per-volume mounts to authorized users.
- `CNT-R08` A container absent from the engine listing is removed from the store and removal is propagated to subscribers.
- `CNT-R09` Log ingestion normalizes multi-line records, detects JSON logs and guesses levels for structured display.
- `CNT-R10` Expensive measurements such as writable-layer size and volume usage run on separate scheduled monitors instead of per request.
- `CNT-R11` Container events (start, stop, die, destroy) received from the engine are fanned out to all connected clients.

**Stories:**
- `CNT-UC01` [P1] Viewer lists running containers on a host (CNT-R01, CNT-R02, CNT-R05)
  - Given a Docker host with containers matching the label filter, when the store refreshes, then only matching containers appear in listings
  - Given the engine event stream drops, when it reconnects, then a full refresh reconciles any missed start or stop events
- `CNT-UC02` [P2] Viewer inspects a container's mounts (CNT-R07, CNT-R10)
  - Given a visible container, when the viewer requests its volume details, then the mounted volumes with measured sizes are returned

## actions (ACT) - Privileged container and host operations (start, stop, restart, remove, update, prune, scale, exec) gated by auth roles, per-user action filters and engine capabilities.
- **ContainerAction**: type (start|stop|restart|remove), container_id, host, status
- **UpdateRecord**: container_id, old_image, new_image, completed_at
- States ContainerAction: requested -> executing -> succeeded | failed
- States UpdateRecord: pending -> applied | failed
- `ACT-R01` Container actions are start, stop, restart and remove, dispatched to the engine of the host owning the container.
- `ACT-R02` Actions require the actions role when authentication is enabled; with auth disabled every user is permitted.
- `ACT-R03` Even holding the actions role, a container outside the user's action_filters cannot be acted upon.
- `ACT-R04` Image update requires the actions role plus the update role, and is refused with conflict when the container is not running.
- `ACT-R05` Host prune requires the actions role plus the cleanup role and removes only resources the engine reports as reclaimable.
- `ACT-R06` Swarm service scale and Kubernetes workload rollout restart are host-level operations behind the same role gates as container actions.
- `ACT-R07` Exec and attach open an interactive terminal into the container and require the shell role.
- `ACT-R08` Start and restart are refused on swarm task containers because Swarm owns their lifecycle; the error directs the user to restart the service.
- `ACT-R09` Update records capture image transitions so a viewer can display the version change above a recreated container's logs.
- `ACT-R10` Unknown action names are rejected as bad requests before reaching the engine.

**Stories:**
- `ACT-UC01` [P1] Operator restarts a failing container (ACT-R01, ACT-R02, ACT-R03)
  - Given an operator whose action_filters include the container, when they POST action restart, then the engine restarts it and the request returns no content
  - Given a user without the actions role, when they attempt the same action, then the request is forbidden
  - Given a container outside the user's action_filters, when they attempt an action, then the request is forbidden
- `ACT-UC02` [P2] Operator updates a container image (ACT-R04, ACT-R09)
  - Given a running container and a user with actions and update roles, when they request an update, then the new image is pulled and the container recreated, and an update record is stored
  - Given a stopped container, when an update is requested, then it is refused with conflict
- `ACT-UC03` [P3] Operator opens a shell into a container (ACT-R07)
  - Given a user with the shell role, when they open attach or exec, then a terminal WebSocket session into the container is established

## auth (AUT) - Pluggable authentication (none, simple users.yml JWT, forward proxy, OAuth/OIDC) issuing sessions with a bitmask role model, per-user label and action filters.
- **User**: username, email, password_hash, roles, container_labels, action_filters
- **Session**: token, user, expires_at
- **AuthProvider**: type (none|simple|forward-proxy|oidc), config
- States Session: issued -> active -> expired | revoked
- States User: active -> disabled
- `AUT-R01` Four auth providers exist: none grants open access, simple uses users.yml with JWT sessions, forward-proxy trusts upstream headers, and oidc delegates to an external provider.
- `AUT-R02` Simple auth stores users in a YAML file with password hashes, roles, container label filters and action filters; sessions are JWTs with a configurable TTL.
- `AUT-R03` The JWT signing key derives from a persisted random secret combined with user password hashes and linked OAuth accounts, so credential or link changes invalidate outstanding sessions.
- `AUT-R04` Roles are a bitmask of shell, actions, download, notifications, cloud, update and cleanup; all grants everything and a caret prefix negates a role after inclusions are applied.
- `AUT-R05` The actions role implicitly grants update and cleanup unless they are explicitly negated.
- `AUT-R06` Forward-proxy auth trusts configurable headers carrying user, email, name, filter and roles from an upstream authenticating proxy.
- `AUT-R07` OAuth sign-in with providers such as GitHub links an external identity to a local user and issues the same JWT session as password login.
- `AUT-R08` Container label filters restrict which containers a user can see; action_filters further restrict which visible containers they may act on.
- `AUT-R09` The setup wizard can create the first account and choose the auth provider, and settings locked by flags or environment cannot be changed through it.

**Stories:**
- `AUT-UC01` [P1] User signs in with username and password (AUT-R01, AUT-R02, AUT-R03)
  - Given a user defined in users.yml, when they submit valid credentials, then a JWT session is issued carrying their roles and filters
  - Given a wrong password, when login is attempted, then authentication fails without issuing a token
- `AUT-UC02` [P2] Admin restricts a user to specific containers (AUT-R04, AUT-R08)
  - Given a user with roles all and filter app=web, when they list containers, then only containers labeled app=web are visible
  - Given the same user tries to act on a container outside action_filters, when the action is requested, then it is forbidden
- `AUT-UC03` [P2] Deployment behind an authenticating reverse proxy (AUT-R06)
  - Given forward-proxy auth configured with header names, when a request arrives with those headers, then the user and roles are taken from the headers without a password prompt

## notifications (NOT) - User-defined alert rules evaluated against container logs, resource stats and lifecycle events via expr expressions, dispatched through webhook or environment channels with per-container cooldowns and YAML persistence.
- **NotificationRule**: id, name, enabled, container_expression, log_expression, metric_expression, event_expression, dispatcher_ids, cooldown
- **Dispatcher**: id, name, type (webhook|environment), config
- **Alert**: rule_id, container_id, triggered_at, cooldown_until
- States NotificationRule: enabled -> disabled
- States Alert: triggered -> cooldown -> retriggered
- `NOT-R01` Notification rules subscribe to container log patterns, resource metric thresholds, lifecycle events or a combination of them.
- `NOT-R02` Rule expressions are compiled with expr at save time against typed environments for container, log, stat and event payloads, and invalid expressions are rejected.
- `NOT-R03` A rule only evaluates events from containers that pass its container filter expression and the configured host label filters.
- `NOT-R04` Each rule binds to one or more dispatchers; the webhook dispatcher renders a configurable message template before POSTing.
- `NOT-R05` A per-container cooldown suppresses repeat notifications for the same alert within the configured seconds, and zero disables cooldown.
- `NOT-R06` Rules and dispatchers persist to YAML files and are reloaded on restart and propagated to connected agents.
- `NOT-R07` Webhook delivery refuses loopback, link-local and IPv6 transition addresses that embed private IPv4, while RFC1918 LAN targets remain allowed.
- `NOT-R08` Dispatch concurrency is bounded by a weighted semaphore so slow channels cannot stall notification processing unboundedly.
- `NOT-R09` A preview endpoint evaluates a rule expression against sample input without dispatching, letting users validate rules before saving.

**Stories:**
- `NOT-UC01` [P1] Admin creates an alert for error logs (NOT-R01, NOT-R02, NOT-R04)
  - Given a dispatcher configured with a webhook URL, when the admin saves a rule whose log expression matches ERROR lines, then matching log events trigger a templated webhook POST
  - Given an invalid expression, when the rule is saved, then the request fails with a compile error
- `NOT-UC02` [P2] Alert storm is dampened by cooldown (NOT-R05)
  - Given a rule with cooldown 300 on a flapping container, when the condition triggers repeatedly, then at most one notification per 300 seconds is dispatched for that container

## hosts (HST) - Multi-host orchestration across server, swarm and Kubernetes modes plus mutual-TLS gRPC agents, with per-host container stores, retry with backoff and bounded event fan-out.
- **Host**: id, name, mode, address, available
- **AgentConnection**: host_id, tls_cert, connected_at, status
- States Host: connected -> degraded -> unavailable -> connected
- States AgentConnection: disconnected -> connecting -> connected -> closed
- `HST-R01` Deployment modes are server for a local Docker socket, swarm for Docker Swarm nodes discovered by DNS, k8s for a Kubernetes cluster and agent for remote gRPC endpoints.
- `HST-R02` In server and swarm modes, remote agents connect over mutual-TLS gRPC and appear as additional hosts with their own container stores.
- `HST-R03` Swarm mode resolves node addresses through DNS lookups and creates one client per discovered node.
- `HST-R04` Failed hosts are retried with backoff and their containers remain listed in an unavailable state rather than disappearing.
- `HST-R05` Container event delivery to subscribers is bounded so one stalled consumer loses its own messages instead of blocking the shared store loop.
- `HST-R06` Managing instances push configuration such as notification rules and cloud settings to agents, and removed agents have that configuration cleared.
- `HST-R07` Host identity defaults to the machine hostname and can be overridden by configuration for stable naming.
- `HST-R08` Multi-container log views merge streams across hosts while preserving per-host attribution on every log event.
- `HST-R09` Kubernetes mode watches resources within a configured namespace and label filter.

**Stories:**
- `HST-UC01` [P1] Viewer sees containers from many swarm nodes (HST-R01, HST-R03, HST-R08)
  - Given a swarm with three nodes, when Dozzle runs in swarm mode, then containers from all nodes appear as separate hosts and can be viewed merged
  - Given a node goes down, when its client fails, then its containers show unavailable while other hosts keep streaming
- `HST-UC02` [P2] Admin pairs a remote agent (HST-R02, HST-R06)
  - Given an agent with a valid certificate, when it connects to the server, then its containers appear as a host and notification rules are pushed to it

## Non-functional
- `NF01` Live log streams use Server-Sent Events with periodic ping and a configurable retry hint for client reconnects.
- `NF02` Every container lookup is filtered by the requesting user's label filters, and actions additionally require an action_filters match.
- `NF03` Container state per host is cached from the engine event stream with immutable entries and refresh-on-reconnect reconciliation.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream amir20/dozzle at commit 79390677ce31ee2909f1ec2b02ecbb11f1f42eaa on branch main.
- `A02` Coverage is partial and focuses on backend behavior; the Vue frontend, cloud features and MCP are out of scope.
- `A03` Dozzle Cloud hooks are treated as an external system; only the local contract (alerts, metrics push, notifications) is specified.

## Constraints
- **team**: Upstream open-source project; spec describes extracted upstream behavior, not a product being built
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['go', 'vue-3', 'grpc', 'sse', 'yaml']
- **infra_forbidden**: ['managed-cloud-required']

## Technical plan
- **backend**: Go HTTP/gRPC server with pluggable container engine clients (docker, swarm, kubernetes)
- **frontend**: Vue 3 SPA served by the backend
- **realtime**: Server-Sent Events for live log streaming with ping and retry hints
- **auth**: pluggable providers: none, simple user store, forward-proxy headers, OIDC
- **agents**: optional dozzle-agent over gRPC+TLS for remote or restricted hosts
- **storage**: in-memory container state cache reconciled from engine events; embedded store for users and sessions
- `D01` Go backend plus Vue 3 single-page frontend serving docker, swarm and kubernetes hosts
  - because: constraints infra_allowed lists go and vue-3 and Host.mode covers kubernetes; a single binary plus static UI fits self-hosted sidecar deployment
  - rejected: desktop app or heavyweight agent framework
  - accepted_loss: UI capabilities limited to what the web app exposes
  - revisit_when: users demand a native desktop client
- `D02` Server-Sent Events for live log tailing
  - because: NF01: one-directional push with periodic ping and reconnect hint suits log streaming
  - rejected: bidirectional websocket channel
  - accepted_loss: no client-to-server messages on the stream itself
  - revisit_when: interactive log commands over the stream are needed
- `D03` Server-side per-user label and action filters on every lookup
  - because: NF02/NF03: shared hosts must not leak containers across users
  - rejected: client-side filtering only
  - accepted_loss: filter evaluation cost on each request
  - revisit_when: filter evaluation becomes a measured bottleneck

## Data model
- **ContainerAction**: type (start|stop|restart|remove), container_id, host, status
  - container_id -> Container (many-to-one)
  - host -> Host (many-to-one)
- **UpdateRecord**: container_id, old_image, new_image, completed_at
  - container_id -> Container (many-to-one)
- **User**: username, email, password_hash, roles, container_labels, action_filters
- **Session**: token, user, expires_at
  - user -> User (many-to-one)
- **AuthProvider**: type (none|simple|forward-proxy|oidc), config
- **Container**: id, name, image, state, health, host, labels, stats, group
  - host -> Host (many-to-one)
- **Host**: id, name, mode (server|swarm|k8s|agent), available, mode, address
- **ContainerStat**: cpu, memory, network_rx, network_tx, timestamp
- **AgentConnection**: host_id, tls_cert, connected_at, status
  - host_id -> Host (one-to-one)
- **LogEvent**: id, timestamp, stream (stdout|stderr), message, level, container_id, host
  - container_id -> Container (many-to-one)
  - host -> Host (many-to-one)
- **LogStream**: scope (container|containers|labels|group|host), filters, since, std_types
- **NotificationRule**: id, name, enabled, container_expression, log_expression, metric_expression, event_expression, dispatcher_ids, cooldown
  - dispatcher_ids -> Dispatcher (many-to-many)
- **Dispatcher**: id, name, type (webhook|environment), config
- **Alert**: rule_id, container_id, triggered_at, cooldown_until
  - rule_id -> NotificationRule (many-to-one)
  - container_id -> Container (many-to-one)

## Contracts
- Contract `engine-events` [event] docker -> containers (CNT-R01, CNT-R02, CNT-R03, HST-R03, HST-R04)
  - idempotency: state cache entries immutable; reconnect reconciles drift
  - on_failure: engine stream reconnects and refreshes cached container state
- Contract `live-log-stream` [http] logs -> browser (LOG-R01, LOG-R02, LOG-R03, LOG-R04, LOG-R05, LOG-R06)
  - idempotency: stream resumes via since/cursor parameters
  - on_failure: client reconnects with retry hint; ping keeps connection alive
- Contract `agent-link` [http] dozzle-agent -> hosts (HST-R05, HST-R06, HST-R07, HST-R08, HST-R09)
  - idempotency: agent reconnects resume container state sync
  - on_failure: agent retries connection; host marked unavailable until reconnect
- Contract `dispatch-alert` [event] notifications -> webhook-endpoint (NOT-R01, NOT-R02, NOT-R03, NOT-R04, NOT-R05, NOT-R06)
  - idempotency: cooldown window suppresses duplicate alerts per rule
  - on_failure: failed dispatch logged; rule cooldown prevents alert storms
- Contract `authenticate` [http] oidc-provider -> auth (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05, AUT-R06)
  - idempotency: session tokens expire; OIDC flow is stateless per request
  - on_failure: auth falls back to next configured provider or denies access

---
Gate status: OK
