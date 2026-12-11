# Spec (generated; do not edit)

**Open-source health information exchange (HIE) mediator that routes, orchestrates, monitors and retries transactions between clients and health information systems.**  (size M)

**Users:** admin: Administrator who manages channels, routes, users, roles, clients and system configuration; operator: Operations staff who monitors transactions, reruns failed transactions and manages alerts; client_app: Registered client application authenticated via client credentials or token that sends requests through channels; channel_service: External health information system reachable through a configured channel route; mediator: Downstream mediator responding in the OpenHIM mediator JSON format with orchestrations

**Scope:** channel definition and matching (URL pattern, HTTP methods, content types, regex/XPath/JSON content matchers, priority ordering); routing to primary and secondary endpoints (HTTP, TCP, TLS, Kafka, polling) with path transforms, auth forwarding and TLS keystore; transaction recording with request/response/orchestration metadata and status lifecycle; transaction rerun (single and bulk via tasks), transaction visibility ACLs and auto-retry; clients, users, roles and fine-grained permissions per resource; channel alerts, polling schedules and mediator/app registration

**Out of scope:** openhim-console UI behavior and visualizers beyond their data contracts; OpenHIM agent (openhim-agent-nodejs) internals; FHIR resource mapping and specific HIE message semantics; Kafka broker configuration and cluster operations; deployment manifests and infrastructure provisioning

## channels (CHN) - Channel definitions, request matching criteria, channel-level authorization lists, alerts and polling schedules.
- **Channel**: id, name, description, url_pattern, methods, match_content_types, match_content_regex, match_content_xpath, match_content_json, match_content_value, priority, type, status, auth_type, allow, whitelist, is_asynchronous_process, request_body, response_body, max_body_age_days, timeout, routes, alerts, tx_view_acl, tx_view_full_acl, tx_rerun_acl, auto_retry_enabled, auto_retry_period_minutes, auto_retry_max_attempts, polling_schedule, rewrite_urls
- States Channel: enabled -> disabled -> deleted
- `CHN-R01` A channel is uniquely named and matches inbound requests by URL regex pattern, HTTP method list and optional content-type list; all criteria must match.
- `CHN-R02` Optional content matchers (regex, XPath with value, JSON path with value) further restrict matching; a matcher expression without a value makes the channel invalid and never matches.
- `CHN-R03` Channels are evaluated in ascending priority order and the first enabled channel matching all criteria is selected; only enabled channels participate.
- `CHN-R04` A channel with auth_type public accepts any request; private channels require the caller to be listed in the allow list (by role or clientID) and optionally pass the IP whitelist.
- `CHN-R05` Channel status is enabled, disabled or deleted; disabled channels are skipped during matching.
- `CHN-R06` A channel defines its own routes (endpoints) plus matching and body-capture flags (request_body, response_body) controlling whether payloads are stored.
- `CHN-R07` Channel body retention is bounded by max_body_age_days; bodies older than the limit are cleared in bulk.
- `CHN-R08` A channel marked is_asynchronous_process returns HTTP 202 for successful responses and keeps the transaction in Pending Async until async completion.
- `CHN-R09` Channel ACL lists (tx_view_acl, tx_view_full_acl, tx_rerun_acl) control which roles may view, view bodies of, or rerun transactions on that channel.
- `CHN-R10` Channel alerts fire on configured transaction statuses or when auto-retry attempts are exhausted, notifying configured contact groups and users.
- `CHN-R11` Polling-type channels carry a cron polling_schedule that triggers inbound polling jobs; a polling channel without a schedule cannot be registered.
- `CHN-R12` Channels support URL rewriting rules (from/to host and port with optional path transform) applied when forwarding requests.
- `CHN-R13` A channel may enable auto-retry with a period in minutes and a max attempts cap (0 means unlimited).

**Stories:**
- `CHN-UC01` [P1] Admin configures a channel so client requests route to the right services (CHN-R01, CHN-R02, CHN-R03, CHN-R04)
  - Given a channel with urlPattern, methods and allow list, when a matching authenticated request arrives, then the channel is selected and the request proceeds to routing
- `CHN-UC02` [P2] Operator restricts who can rerun transactions on a sensitive channel (CHN-R09)
  - Given a channel with tx_rerun_acl listing specific roles, when a user without those roles attempts rerun, then the request is forbidden
- `CHN-UC03` [P3] Admin schedules a polling channel to pull data periodically (CHN-R11)
  - Given a polling channel with a cron schedule, when the scheduler fires, then an inbound poll transaction is triggered for that channel

## routing (RTR) - Route execution to endpoints - primary/secondary routes, HTTP/TCP/TLS/Kafka transports, path transforms, auth forwarding, TLS keystore and mediator responses.
- **Route**: id, name, type, status, secured, host, port, path, path_transform, primary, username, password, forward_auth_header, wait_primary_response, status_codes_check, kafka_client_id, kafka_topic
- **Keystore**: id, key, cert, ca
- States Route: enabled -> disabled
- `RTR-R01` A channel may contain multiple routes but at most one enabled primary route; more than one primary aborts the transaction with an error.
- `RTR-R02` The primary route's response is returned to the caller; non-primary routes are fire-and-store and their responses are recorded on the transaction without affecting the client response.
- `RTR-R03` Routes flagged wait_primary_response execute only after the primary route completes and only when the primary status matches the route's status_codes_check list (supports wildcard like 5xx).
- `RTR-R04` Route types are http (default), tcp, tls and kafka; kafka routes publish to a configured topic via a kafka client id.
- `RTR-R05` A route path may be transformed by path_transform rules before forwarding; the query string is always preserved.
- `RTR-R06` The incoming authorization header is stripped before forwarding unless the route sets forward_auth_header; routes may carry their own basic-auth username/password.
- `RTR-R07` TLS client certificates and CA certificates come from the keystore; routes can reference a specific CA cert for mutual TLS.
- `RTR-R08` A route may be marked secured requiring client certificate authentication.
- `RTR-R09` A downstream mediator may respond with content-type application/json+openhim containing a response object, orchestrations and properties; the mediator-supplied status overrides the computed transaction status.
- `RTR-R10` Internal server errors on the primary route set auto-retry eligibility and record the error on the transaction; non-primary route errors are stored per-route without failing the client call.
- `RTR-R11` Set-Cookie headers from downstream responses are propagated to the client with cookie attributes preserved; redirect Location headers are honored for 3xx statuses.
- `RTR-R12` The X-OpenHIM-TransactionID header is echoed back on responses when present on the request.

**Stories:**
- `RTR-UC01` [P1] Request fans out to a primary service and audit secondary services (RTR-R02, RTR-R03)
  - Given a channel with one primary and secondary routes, when a request arrives, then the primary response is returned to the client while secondary responses are stored on the transaction
- `RTR-UC02` [P2] Downstream mediator controls transaction status and orchestrations (RTR-R09)
  - Given a primary route returning application/json+openhim, when the mediator body includes a status, then the transaction adopts that status and stores the orchestrations
- `RTR-UC03` [P3] Route forwards to a Kafka topic instead of HTTP (RTR-R04)
  - Given a kafka-type route, when executed, then the request is published to the configured topic through the kafka producer manager

## transactions (TXN) - Transaction lifecycle - creation, status computation, orchestrations, rerun capability and visibility ACLs.
- **Transaction**: id, client_id, client_ip, parent_id, child_ids, channel_id, request, response, routes, orchestrations, properties, can_rerun, auto_retry, auto_retry_attempt, was_rerun, error, status
- **Task**: id, status, transactions, created, completed_date, user, remaining_transactions, total_transactions
- States Transaction: Processing -> Pending Async | Successful | Completed | Completed with error(s) | Failed
- States Task: Queued -> Processing -> Completed | Paused | Cancelled
- `TXN-R01` Every inbound request that matches a channel creates a transaction recording client id, IP, channel, full request and a Processing (or Pending Async for async channels) status.
- `TXN-R02` The final status is Successful when the primary response is 2xx and all routes succeed; Completed when the primary is 4xx with successful routes; Failed on 5xx; Completed with error(s) when secondary routes fail.
- `TXN-R03` A mediator-supplied status in an application/json+openhim response overrides all computed status logic.
- `TXN-R04` Transactions stuck in Processing at startup are resolved to Failed with an error noting the crash, since no response was ever recorded.
- `TXN-R05` Orchestrations record per-route request/response (or error) for the primary route only; non-primary route results are stored under routes on the transaction.
- `TXN-R06` Transactions are rerunnable only when can_rerun is true; it is cleared when the channel does not store request bodies for POST/PUT/PATCH or when bodies exceed the size limit.
- `TXN-R07` Rerunning a transaction creates a child transaction linked by parent_id/child_ids and marks the original as was_rerun.
- `TXN-R08` Viewing transaction bodies requires channel tx_view_full_acl membership; listing metadata requires tx_view_acl; users see only channels their roles permit.
- `TXN-R09` Bulk rerun creates a Task grouping transaction ids; the task tracks per-transaction status (Queued, Processing, Completed, Failed) and progress counters.
- `TXN-R10` Transactions on async channels return 202 to the caller and remain Pending Async until the async process completes.
- `TXN-R11` Transaction queries are indexed on request timestamp, channel+timestamp, status+timestamp and child ids for dashboard performance.
- `TXN-R12` Task statuses are Queued, Processing, Paused, Cancelled, Completed or Pending Async; a task completes when all its transactions finish.

**Stories:**
- `TXN-UC01` [P1] Client submits a request and the exchange is fully recorded (TXN-R01, TXN-R02)
  - Given an authorized channel match, when the request completes, then a transaction exists with request, response, routes and a computed final status
- `TXN-UC02` [P1] Operator investigates a failed transaction and reruns it (TXN-R06, TXN-R07, TXN-R08)
  - Given a failed transaction with can_rerun true and rerun ACL, when the operator reruns it, then a child transaction is created linked to the parent
- `TXN-UC03` [P2] Operator bulk-reruns many failed transactions as a task (TXN-R09, TXN-R12)
  - Given a list of transaction ids, when bulk rerun is requested, then a task is created tracking each transaction's rerun status until completion

## clients-access (CLI) - Users, clients, roles with fine-grained permissions, and authentication protocols (local password, basic, token, OpenID).
- **User**: id, firstname, surname, email, provider, groups, msisdn, daily_report, weekly_report, token, expiry, locked
- **Client**: id, client_id, client_domain, name, roles, custom_token_id, password_hash, cert_fingerprint, organization, location
- **Role**: id, name, permissions
- **Passport**: id, protocol, email, password_hash, password_salt
- States User: active -> locked
- `CLI-R01` A user registers with unique email, first and last name; local users get a Passport holding a hashed password.
- `CLI-R02` Users authenticate via local password, HTTP basic, token header, or OpenID Connect; enabled protocols are configuration-driven and tried in order.
- `CLI-R03` Passwords are hashed with a per-user salt and algorithm before storage; plaintext passwords never persist.
- `CLI-R04` A client application is identified by a unique clientID within a client domain and carries a list of role names used for channel authorization.
- `CLI-R05` Roles bundle permissions as boolean flags per resource (channel, client, transaction, user, audit, contact list, mediator, certificates, logs, apps) with all/specified granularity.
- `CLI-R06` Authorization checks resolve the caller's group names to Role documents and require the matching permission flag; missing roles deny access.
- `CLI-R07` Transaction visibility permissions distinguish view-all, view-specified channels, view-body and rerun scopes.
- `CLI-R08` Users can be locked; a locked user cannot authenticate.
- `CLI-R09` Users may subscribe to daily and weekly report emails via flags on the user record.
- `CLI-R10` OpenID-authenticated users map to local user records by email; the provider field records the authentication protocol used.
- `CLI-R11` Custom token ids on clients allow token-based authentication without a password.
- `CLI-R12` User email is the unique login identifier across providers.

**Stories:**
- `CLI-UC01` [P1] Admin creates a user with a role granting channel and transaction permissions (CLI-R01, CLI-R03, CLI-R05, CLI-R06)
  - Given a new user assigned a role with transaction-view-all, when they authenticate and list transactions, then they see all transactions
- `CLI-UC02` [P1] Client application authenticates and sends channel traffic (CLI-R02, CLI-R04, CLI-R11)
  - Given a registered client with credentials or token, when it calls the API with proper auth headers, then ctx.authenticated carries its roles for channel authorization
- `CLI-UC03` [P2] Admin locks a compromised account (CLI-R08)
  - Given a locked user, when they attempt to authenticate, then access is denied

## tasks-alerts (TSK) - Scheduled and reactive tasks - auto-retry queue, bulk rerun tasks and channel alert evaluation/notification.
- **AutoRetry**: id, transaction_id, channel_id, request_timestamp
- **Alert**: id, channel_id, status, condition, groups, users
- **Task**: id, status, transactions, user, remaining_transactions
- States Task: Queued -> Processing -> Completed | Paused | Cancelled
- `TSK-R01` When a transaction fails or errors and the channel has autoRetryEnabled, it is queued in the auto-retry store with channel and request timestamp.
- `TSK-R02` A retry becomes eligible only after autoRetryPeriodMinutes have elapsed since the original request timestamp.
- `TSK-R03` Retries stop being queued once autoRetryMaxAttempts is reached (0 means unlimited attempts).
- `TSK-R04` Only channels with autoRetryEnabled and status enabled participate in auto-retry polling.
- `TSK-R05` Channel alerts evaluate transaction statuses; a status alert fires when matching transactions complete with the configured status, optionally gated by a failure rate.
- `TSK-R06` An auto-retry-max-attempted alert fires when a failing transaction reaches its retry cap.
- `TSK-R07` Alerts notify configured contact groups and users via email with transaction links back to the console.
- `TSK-R08` Bulk rerun creates a Task that processes its transactions in batches; the task records created/completed timestamps, owning user and remaining/total counters.
- `TSK-R09` Tasks can be paused and cancelled; per-transaction entries track Queued, Processing, Completed or Failed plus rerun id and status.
- `TSK-R10` Scheduled polling jobs are registered per polling channel by cron schedule and cancelled when the channel is removed or disabled.

**Stories:**
- `TSK-UC01` [P1] Failed transaction auto-retries per channel policy (TSK-R01, TSK-R02, TSK-R03, TSK-R04)
  - Given a channel with autoRetryEnabled, period 60 and max 3, when a transaction fails, then it is queued and retried up to 3 times after the period elapses
- `TSK-UC02` [P1] Channel alert notifies contacts when transactions hit a status (TSK-R05, TSK-R07)
  - Given a channel alert on status Failed, when matching transactions complete, then configured groups and users receive an email listing the transaction links
- `TSK-UC03` [P2] Operator bulk-reruns transactions and tracks the task (TSK-R08, TSK-R09)
  - Given a bulk rerun request, when the task runs, then each transaction's rerun status is tracked and the task completes when all finish

## Non-functional
- `NF01` All state is persisted in MongoDB via Mongoose models; the API database and default database are separate connections.
- `NF02` Channel matching is deterministic; enabled channels are evaluated in priority order and the first channel matching all criteria wins.
- `NF03` Transaction records store full request/response bodies subject to per-channel body-capture flags and a max body size enforcement that truncates oversized bodies.
- `NF04` Only one primary route per channel is allowed; multiple primary routes abort routing with an error.
- `NF05` The mediator response format (application/json+openhim) lets a downstream mediator override the transaction status and supply orchestrations and properties.
- `NF06` Every transaction carries a unique X-OpenHIM-TransactionID propagated to downstream responses; transactions stuck in Processing at startup are marked Failed on boot.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream jembi/openhim-core-js at commit b62a2e4dbdc644128aa47da7fb73d9c6277dbb27 on branch master; the default branch is master.
- `A02` Extraction covers the Node.js/Koa core (models, middleware, API, protocols); the console frontend and agent are separate repositories and out of scope.

## Constraints
- **team**: Jembi Health Systems / OpenHIM community contributors
- **deadline**: na: ongoing open-source project released on maintainer schedule
- **budget_monthly**: na: community-maintained open source without commercial hosting budget
- **infra_allowed**: ['mongodb', 'kafka', 'koa node.js runtime', 'agenda job scheduler', 'smtp email alerts', 'docker']
- **infra_forbidden**: ['kubernetes', 'microservices', 'service mesh']

## Technical plan
- **runtime**: Node.js on Koa with Passport auth and koa middleware chain
- **datastore**: MongoDB via Mongoose for config, transactions and audit logs
- **jobs**: Agenda MongoDB-backed job scheduler for polling, auto-retry and reports
- **messaging**: Apache Kafka via kafkajs for kafka-type routes and async channels
- **alerts**: nodemailer SMTP for alert and report emails; Prometheus client metrics
- **admin**: Handlebars server-rendered console with REST/JSON API
- `D01` One Node.js Koa process mediating all channels, routes and transaction logging
  - because: constraints.infra_allowed lists koa node.js runtime and mongodb; a single mediator keeps routing deterministic
  - rejected: per-channel or per-route services
  - accepted_loss: a single-process throughput ceiling
  - revisit_when: throughput requirements force horizontal scaling
- `D02` Kafka is an optional route type and async channel backend, not the core transport
  - because: constraints.infra_allowed lists kafka and RTR-R04 defines kafka routes for event-style health data exchange
  - rejected: making Kafka the mandatory message bus for all traffic
  - accepted_loss: two routing paths (HTTP and Kafka) to maintain
  - revisit_when: Kafka usage becomes dominant enough to simplify the model
- `D03` Every mediated transaction is persisted in MongoDB with TTL-bounded bodies
  - because: operators must audit, inspect and rerun exchanges; max_body_age_days bounds retention per CHN-R07
  - rejected: stateless pass-through without persistence
  - accepted_loss: storage growth proportional to mediated traffic
  - revisit_when: retention requirements exceed MongoDB TTL index limits
- `D04` Client authentication via local Passport strategies plus OpenID Connect and custom tokens
  - because: health facilities use different identity providers and machine clients need token auth per CLI-R02
  - rejected: single local-password authentication only
  - accepted_loss: multiple auth paths to secure, test and audit
  - revisit_when: an enterprise healthcare auth standard is mandated

## Data model
- **Channel**: id, name, description, url_pattern, methods, match_content_types, match_content_regex, match_content_xpath, match_content_json, match_content_value, priority, type, status, auth_type, allow, whitelist, is_asynchronous_process, request_body, response_body, max_body_age_days, timeout, routes, alerts, tx_view_acl, tx_view_full_acl, tx_rerun_acl, auto_retry_enabled, auto_retry_period_minutes, auto_retry_max_attempts, polling_schedule, rewrite_urls
  - routes -> Route (one-to-many)
  - alerts -> Alert (one-to-many)
  - channel_id -> Transaction (one-to-many)
- **Route**: id, name, type, status, secured, host, port, path, path_transform, primary, username, password, forward_auth_header, wait_primary_response, status_codes_check, kafka_client_id, kafka_topic
- **Keystore**: id, key, cert, ca
- **Transaction**: id, client_id, client_ip, parent_id, child_ids, channel_id, request, response, routes, orchestrations, properties, can_rerun, auto_retry, auto_retry_attempt, was_rerun, error, status
  - channel_id -> Channel (many-to-one)
  - client_id -> Client (many-to-one)
  - parent_id -> Transaction (many-to-one)
- **Task**: id, status, transactions, user, created, completed_date, remaining_transactions, total_transactions
  - user -> User (many-to-one)
  - transactions -> Transaction (many-to-many)
- **AutoRetry**: id, transaction_id, channel_id, request_timestamp
  - transaction_id -> Transaction (many-to-one)
  - channel_id -> Channel (many-to-one)
- **Alert**: id, channel_id, status, condition, groups, users
  - channel_id -> Channel (many-to-one)
- **User**: id, firstname, surname, email, provider, groups, msisdn, daily_report, weekly_report, token, expiry, locked
- **Client**: id, client_id, client_domain, name, roles, custom_token_id, password_hash, cert_fingerprint, organization, location
  - roles -> Role (many-to-many)
- **Role**: id, name, permissions
- **Passport**: id, protocol, email, password_hash, password_salt

## Contracts
- Contract `channel_matching` [http] channels -> routing -> transactions (CHN-R01, CHN-R03, CHN-R05)
- Contract `route_forwarding` [http] routing -> downstream health information systems (FHIR, HL7, XDS) (RTR-R01, RTR-R02, RTR-R04, RTR-R06)
- Contract `kafka_route_publish` [queue] routing -> Kafka brokers and topic consumers -> downstream health information systems (FHIR, HL7, XDS) (RTR-R04, TXN-R02)
  - idempotency: each publish is recorded in the transaction orchestration so reruns do not double-publish silently
  - on_failure: publish errors mark the route/transaction failed and make it eligible for auto-retry per RTR-R10
- Contract `transaction_monitoring_api` [http] transactions -> clients-access -> tasks-alerts (TXN-R01, TXN-R08, TXN-R11)
- Contract `auto_retry` [job] tasks-alerts -> channels -> transactions (TSK-R01, TSK-R04, CHN-R13, TXN-R06)
  - idempotency: auto_retry_attempt counter and max attempts cap prevent unbounded retries per CHN-R13
  - on_failure: exhausted retries leave the transaction in error state and fire channel alerts
- Contract `alert_notifications` [event] tasks-alerts -> clients-access -> SMTP email server (TSK-R05, TSK-R07, CHN-R10)
  - idempotency: alert records track status so a fired alert is not re-sent for the same condition window
  - on_failure: delivery failure is retried by the alert scheduler and visible in alert status
- Contract `client_auth` [http] clients-access -> channels -> transactions (CLI-R01, CLI-R02, CLI-R10)

---
Gate status: OK
