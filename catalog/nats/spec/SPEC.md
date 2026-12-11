# Spec (generated; do not edit)

**Message broker where clients publish and subscribe subjects with at-most-once core delivery and JetStream adds persistent replicated streams, consumers, KV buckets and object storage.**  (size L)

**Users:** application: Client process connecting over NATS protocols (core NATS, MQTT, WebSocket) that publishes, subscribes and manages JetStream resources; operator: Server administrator who configures accounts, users, limits, clustering and gateways; service_account: Account-scoped identity (user with nkey or JWT credentials) restricted by subject permissions and account boundaries

**Scope:** core NATS subject-based pub/sub: subjects and wildcards, queue groups, message limits, permissions; account model: users, nkeys/JWT credentials, publish/subscribe permissions, stream and service imports/exports; JetStream: streams, consumers, retention and discard policies, limits, mirroring/sourcing, KV buckets and object store semantics, clustered replication; cluster topology: routes, gateways and leaf nodes for multi-server and multi-cluster deployments; operator configuration: server limits, account limits and authentication configuration surface

**Out of scope:** MQTT and WebSocket protocol adaptation details beyond sharing the same subject semantics; monitoring endpoints (HTTP /varz, /connz, /jsz) and msgtrace internals; JetStream file store layout, Raft implementation internals and snapshot/restore mechanics; client libraries (nats.go, nats.js, nats.py) behavior beyond server-enforced semantics; Windows service wrapper and packaging specifics

## clients (CLI) - Subject-based publish/subscribe with wildcard matching, queue groups, payload and flow limits, and per-connection permissions.
- **Client**: id, kind, account, user, connection_state, permissions
- **Subscription**: id, subject, queue_group, pending_limits, sid
- States Client: init -> connected -> closed
- States Subscription: active -> closed
- `CLI-R01` Messages are published to a subject and delivered to every matching subscription; delivery is at-most-once and opportunistic with no persistence.
- `CLI-R02` A subject is a dot-separated token sequence; `*` matches exactly one token and `>` matches one or more trailing tokens.
- `CLI-R03` Subscriptions with the same queue group receive each message at most once, load-balanced across the group members.
- `CLI-R04` A message larger than max_payload (default 1 MiB) is rejected by the server.
- `CLI-R05` Each connection has pending byte and message limits; exceeding them marks the connection a slow consumer and closes it.
- `CLI-R06` The server sends periodic PINGs and closes connections that miss the configured number of PONG replies as stale.
- `CLI-R07` Users can be restricted by publish allow/deny subject lists and subscribe allow/deny subject lists; a denied publish or subscribe is rejected.
- `CLI-R08` A client can be configured to not receive its own published messages (no echo) and to disable verbose protocol responses.
- `CLI-R09` Control lines in the wire protocol are capped by max_control_line; oversized lines are a protocol violation.
- `CLI-R10` Messages carry headers (NATS/1.0) and a reply subject; a request-reply pattern is publish plus subscription on an inbox subject.
- `CLI-R11` A subscription can be created as a queue subscription only with a valid queue group name; plain and queue subscriptions are distinct delivery modes.
- `CLI-R12` Server INFO and CONNECT negotiation establishes protocol version, maximum payload, and client capabilities before any message flows.

**Stories:**
- `CLI-UC01` [P1] Application publishes an event and workers consume it through a queue group (CLI-R01, CLI-R03)
  - Given two queue-group subscribers on the same subject, when a publisher sends one message, then exactly one member receives it
  - Given a plain subscriber, when a publisher sends to a matching subject, then it receives the message with headers and reply metadata
- `CLI-UC02` [P1] Restricted service account exchanges request-reply messages within its subject permissions (CLI-R07, CLI-R10)
  - Given a user with subscribe permission only on 'req.*', when it publishes to 'req.help', then the publish is rejected
  - Given a permitted request subject, when a client publishes with a reply subject, then the responder can publish the response to that reply subject
- `CLI-UC03` [P2] Server protects itself from abusive clients (CLI-R04, CLI-R05, CLI-R06, CLI-R09)
  - Given a message above max_payload, when it is published, then the server rejects it
  - Given a consumer that never reads, when pending limits are exceeded, then the connection is closed as a slow consumer
  - Given a client that stops responding to PING, when ping max is reached, then the connection is closed as stale

## accounts (ACC) - Multi-tenant account model with users authenticated by nkeys or JWTs, per-user subject permissions, and controlled cross-account message and service exchange via imports and exports.
- **Account**: name, users, exports, imports, jetstream_limits, default_permissions
- **User**: nkey, jwt, permissions, signing_keys
- **Export**: account, type, subject, token_required
- **Import**: account, type, subject, to_subject, share
- States Account: active -> updated -> deleted
- States User: active -> revoked
- `ACC-R01` Every client belongs to exactly one account; messages never cross account boundaries unless an explicit import/export pair is configured.
- `ACC-R02` Users authenticate with an nkey or a JWT signed by a trusted issuer; the server resolves the account and user claims from the credential.
- `ACC-R03` A user may carry publish and subscribe permission allow/deny lists that restrict the account-wide defaults.
- `ACC-R04` A stream export publishes account messages on a subject for other accounts to import; an import maps a foreign subject into the local account namespace.
- `ACC-R05` A service export/import pair implements request-reply across accounts; the server tracks response latency and enforces response type permissions.
- `ACC-R06` Exports can require a token (activation) so that only importers presenting the token can use them.
- `ACC-R07` Accounts can declare JetStream resource limits (memory, storage, streams, consumers) that bound what JetStream resources the account may create.
- `ACC-R08` The global account (when configured) receives messages published to subjects with no explicit account match; otherwise unmatched traffic stays within each account.
- `ACC-R09` A JWT user can hold signing keys that let it issue scoped sub-user credentials without contacting the operator.
- `ACC-R10` Account and user claims have an expiry; expired credentials are rejected at connect or on token refresh.
- `ACC-R11` Imports may rewrite subjects via a `to` mapping, so the local namespace differs from the exported subject.
- `ACC-R12` Deleting an account removes its users, subscriptions and JetStream assets; imports referencing it stop resolving.

**Stories:**
- `ACC-UC01` [P1] Operator provisions an account with a user restricted to its own subjects (ACC-R01, ACC-R02, ACC-R03)
  - Given an account with a user allowed only on 'orders.*', when the user publishes to 'billing.*', then the publish is rejected
  - Given two accounts, when a client in account A publishes, then only subscribers in account A receive it
- `ACC-UC02` [P1] Two accounts exchange a service request through export/import (ACC-R04, ACC-R05, ACC-R06)
  - Given account B exports 'help.*' as a service and account A imports it, when A publishes a request, then B receives it and the reply returns to A
  - Given an export requiring a token, when an importer without the token connects, then the import is denied
- `ACC-UC03` [P2] Operator bounds JetStream usage per account (ACC-R07)
  - Given an account with a memory limit, when a stream creation would exceed it, then the API call is rejected

## jetstream (JET) - Persistent streaming layer with account-scoped streams that capture subjects, consumers with deliver/ack policies, limits and optional Raft replication, plus KV and object-store abstractions.
- **Stream**: name, subjects, retention, discard, max_msgs, max_bytes, max_age, max_msgs_per_subject, replicas, storage, mirror, sources, sealed, deny_delete, deny_purge
- **Consumer**: name, stream, durable, deliver_policy, ack_policy, filter_subjects, max_deliver, max_ack_pending, max_waiting, rate_limit_bps, inactive_threshold
- States Stream: created -> updated -> sealed | deleted
- States Consumer: created -> active -> inactive -> deleted
- `JET-R01` JetStream must be enabled for an account before streams, consumers, KV buckets or object stores can be created inside it.
- `JET-R02` A stream binds one or more subjects and stores every message published to them; consumers provide at-least-once delivery with acknowledgements.
- `JET-R03` Stream retention is limits (default), interest (message removed once all consumers ack) or workqueue (removed once the first consumer acks).
- `JET-R04` Discard policy old evicts the oldest messages to satisfy limits; discard new rejects incoming messages, optionally per subject.
- `JET-R05` Stream limits cap max messages, max bytes, max age and max messages per subject, with -1 meaning unlimited; storage is file or memory.
- `JET-R06` A stream deduplicates published messages carrying the same Nats-Msg-Id within its duplicate window.
- `JET-R07` A stream replica count ranges from 1 to 5; replicas above 1 require JetStream clustering and Raft groups per asset.
- `JET-R08` A stream can mirror another stream exactly or source from several upstream streams, with optional subject transforms and filters.
- `JET-R09` Stream updates cannot change name or storage type, cannot move retention to or from workqueue, cannot unseal a sealed stream and cannot cancel deny-delete or deny-purge.
- `JET-R10` Consumer deliver policy selects the start position: all, new only, last, last per subject, or by start time or start sequence.
- `JET-R11` Consumer ack policy is none, all (acking a sequence acks all below) or explicit (default); explicit ack defaults max_ack_pending to 1000 and max_deliver defaults to unlimited (-1).
- `JET-R12` Push consumers deliver to a deliver subject; pull consumers fetch batches with expires or no_wait, and max_waiting bounds queued pull requests.
- `JET-R13` Consumers are durable or ephemeral; ephemeral consumers are deleted after an inactivity threshold that defaults to 5 seconds unless configured otherwise.
- `JET-R14` A consumer can nak a message with a delay to schedule redelivery, term it to stop delivery, or send in-progress flow control; max_deliver caps redeliveries.
- `JET-R15` A KV bucket is a stream named KV_<bucket> whose per-subject limit equals the history depth and whose keys are subjects; an object store is a pair of chunk and metadata streams under $O_<bucket>.

**Stories:**
- `JET-UC01` [P1] Application creates a stream on an order subject and consumes messages reliably (JET-R02, JET-R03, JET-R11)
  - Given a stream on 'orders.*' with limits retention, when a message is published, then it is stored and delivered to consumers until acked and limits are reached
  - Given an interest-retention stream, when all consumers ack a message, then it is removed
- `JET-UC02` [P1] Worker pulls a batch of messages and naks one for later redelivery (JET-R12, JET-R14)
  - Given a pull consumer, when it requests a batch with expires, then up to batch size messages are delivered
  - Given a delivered message, when the consumer naks with a delay, then it is redelivered after the delay
- `JET-UC03` [P1] Operator replicates a stream across the cluster for fault tolerance (JET-R07, JET-R08)
  - Given JetStream clustering enabled, when a stream is created with replicas 3, then its Raft group spans 3 peers
  - Given a replica count above 1 on a standalone server, when the stream is created, then the request is rejected
- `JET-UC04` [P2] Application uses a KV bucket to store per-key latest values with history (JET-R15, JET-R05)
  - Given a KV bucket, when a key is written twice, then only the latest value is visible by default while history retains prior versions up to the limit

## edges (EDG) - Server interconnect protocols that propagate subject interest across routes, gateways and leaf nodes while preserving account isolation and loop prevention.
- **Route**: remote_server, account_interest, cluster_name
- **Gateway**: name, urls, outbound_connections, interest_mode
- **LeafNode**: remote_url, account, hub_spoke
- States Route: connecting -> connected -> closed
- States Gateway: connecting -> connected -> reconnecting
- States LeafNode: connecting -> connected -> reconnecting
- `EDG-R01` Routes form a full mesh or configured cluster between servers in the same cluster; every server must be reachable for JetStream clustered assets to place replicas.
- `EDG-R02` Subject interest is propagated across routes so a message published on one server reaches matching subscribers on any server in the cluster.
- `EDG-R03` A message is never sent back to the route it arrived on; loop prevention uses origin cluster and server identifiers.
- `EDG-R04` Gateways connect distinct clusters (super-cluster); by default only subject interest, not message content, crosses a gateway until a subscriber exists.
- `EDG-R05` Gateway connections are outbound-configured with reconnect and gateway interest-only modes that suppress traffic for subjects with no remote interest.
- `EDG-R06` Leaf nodes extend a cluster or account to remote servers or devices; a leaf connection carries the traffic of one account (or mapped accounts) bidirectionally.
- `EDG-R07` Account isolation holds across routes, gateways and leaf nodes; cross-account visibility still requires explicit imports/exports.
- `EDG-R08` JetStream clustered mode requires routes and places stream and consumer replicas on distinct peers chosen by the metagroup.
- `EDG-R09` A disconnected gateway or route triggers reconnect with configured retry; messages published while disconnected are not queued for the remote side.
- `EDG-R10` Leaf nodes can be configured to solicit or accept connections and to map local accounts to remote accounts, including credential forwarding restrictions.

**Stories:**
- `EDG-UC01` [P1] Publisher on server A reaches subscriber on server B via a route (EDG-R02, EDG-R03)
  - Given two servers clustered by routes, when a client on A publishes to 'events.*' and a client on B subscribes, then B receives the message once
  - Given a routed message, when it would return to its origin server, then the route does not forward it back
- `EDG-UC02` [P2] Two clusters exchange messages only for subjects with remote interest (EDG-R04, EDG-R05)
  - Given gateway interest-only mode, when cluster A has no subscribers for 'x.y', then messages published to 'x.y' are not sent to cluster B
  - Given a subscriber appears in cluster B, when interest propagates, then subsequent 'x.y' messages flow to B
- `EDG-UC03` [P2] Remote device connects as a leaf node to extend the deployment (EDG-R06, EDG-R10)
  - Given a leaf node connection bound to account A, when the remote side publishes, then only account A subscribers receive the message

## Non-functional
- `NF01` Maximum message payload defaults to 1 MiB and is configurable per server via max_payload; control lines are capped by max_control_line and slow consumers are disconnected on pending limits.
- `NF02` Core NATS delivery is at-most-once and opportunistic; JetStream consumers provide at-least-once semantics with explicit acks, redelivery and max delivery limits.
- `NF03` A JetStream stream is replicated with Raft groups; num_replicas is capped at 5 peers and replicated streams require JetStream clustering.
- `NF04` Non-durable (ephemeral) JetStream consumers are auto-deleted after an inactivity threshold that defaults to 5 seconds; durable consumers persist until explicitly deleted.
- `NF05` Account isolation is enforced server-side: clients never receive messages from other accounts unless explicit stream or service imports are configured.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream nats-io/nats-server at commit 28c0c91cb8cd51fa56829758a4a3a48b80fda633 on branch main.
- `A02` Key-value buckets and object stores are modeled as JetStream streams; only server-enforced semantics (stream limits, subject space, rollup headers) are specified, not client library behavior.
- `A03` MQTT and WebSocket protocol adapters are treated as transport variants of the same subject model and their protocol-specific features are out of scope.
- `A04` Leaf node, gateway and route protocols are specified at the routing/interest level; wire-level handshake details are out of scope.

## Constraints
- **infra_allowed**: ['single server', 'cluster of routes', 'super-cluster via gateways', 'leaf nodes']
- **infra_forbidden**: ['external database', 'managed service dependency']
- **team**: upstream open-source maintainers; no single-vendor constraint

## Technical plan
- **server**: Go single binary speaking a text-based client protocol with language client libraries
- **core**: subject-based pub/sub with queue groups and request/reply, at-most-once opportunistic delivery
- **jetstream**: streams with file or memory storage plus durable/ephemeral consumers, Raft groups up to 5 peers
- **topology**: routes for clusters, gateways for super-clusters, leaf nodes for edge
- **security**: nkeys/JWT accounts with imports/exports, permissions and signing keys
- **auth**: operator mode with account resolver or static configuration
- `D01` Single Go server holding all state in-process or via an account resolver service
  - because: constraints.infra_forbidden bans external databases and managed service dependencies; config lives in server/account files or a resolver
  - rejected: SQL-backed account and stream metadata store
  - accepted_loss: large account counts push work to a resolver service
  - revisit_when: account management outgrows file/JWT distribution
- `D02` Core at-most-once messaging plus JetStream at-least-once on the same protocol
  - because: NF02/NF03 split semantics: core is opportunistic, JetStream adds acks, redelivery and max delivery
  - rejected: single guaranteed delivery mode for all traffic
  - accepted_loss: two delivery mental models for operators
  - revisit_when: exactly-once stream processing becomes required
- `D03` Raft-replicated streams capped at 5 peers
  - because: NF03 bounds replication groups; replicated streams require JetStream clustering
  - rejected: asynchronous multi-copy replication
  - accepted_loss: write quorum latency on replicated streams
  - revisit_when: larger replica counts or wider regions are needed
- `D04` Account-scoped isolation enforced server-side
  - because: NF05 clients never see other accounts' messages without explicit imports
  - rejected: client-side tenancy conventions
  - accepted_loss: import/export configuration complexity
  - revisit_when: tenant-per-server deployment is preferred

## Data model
- **Account**: name, users, exports, imports, jetstream_limits, default_permissions
  - users -> User (one-to-many)
  - id -> Export (one-to-many)
  - id -> Import (one-to-many)
- **User**: nkey, jwt, permissions, signing_keys
- **Export**: account, type, subject, token_required
  - account -> Account (many-to-one)
- **Import**: account, type, subject, to_subject, share
  - account -> Account (many-to-one)
  - subject -> Export (many-to-one)
- **Client**: id, kind, account, user, connection_state, permissions
  - account -> Account (many-to-one)
  - user -> User (many-to-one)
  - sid -> Subscription (one-to-many)
- **Subscription**: id, subject, queue_group, pending_limits, sid
  - sid -> Client (many-to-one)
- **Route**: remote_server, account_interest, cluster_name
  - account_interest -> Account (many-to-one)
- **Gateway**: name, urls, outbound_connections, interest_mode
- **LeafNode**: remote_url, account, hub_spoke
  - account -> Account (many-to-one)
- **Stream**: name, subjects, retention, discard, max_msgs, max_bytes, max_age, max_msgs_per_subject, replicas, storage, mirror, sources, sealed, deny_delete, deny_purge
  - stream -> Consumer (one-to-many)
- **Consumer**: name, stream, durable, deliver_policy, ack_policy, filter_subjects, max_deliver, max_ack_pending, max_waiting, rate_limit_bps, inactive_threshold
  - stream -> Stream (many-to-one)

## Contracts
- Contract `core-pubsub` [event] client-applications -> clients (CLI-R01, CLI-R02, CLI-R03, CLI-R04, CLI-R05, CLI-R06, CLI-R07, CLI-R08, CLI-R09, CLI-R10, CLI-R11, CLI-R12)
  - idempotency: at-most-once; no dedup or redelivery
  - on_failure: slow consumers disconnected when pending limits exceeded (NF01)
- Contract `jetstream-publish` [queue] client-applications -> jetstream (JET-R01, JET-R02, JET-R03, JET-R04, JET-R05, JET-R06, JET-R07, JET-R08, JET-R09, JET-R10, JET-R11, JET-R12, JET-R13, JET-R14, JET-R15)
  - idempotency: stream dedup window and msg-id supported per stream config
  - on_failure: publish ack required; no ack means client retries
- Contract `jetstream-consume` [queue] jetstream -> client-applications (JET-R01, JET-R02, JET-R03, JET-R04, JET-R05, JET-R06, JET-R07, JET-R08, JET-R09, JET-R10, JET-R11, JET-R12, JET-R13, JET-R14, JET-R15)
  - idempotency: explicit ack; redelivery after ack_wait up to max_deliver
  - on_failure: max deliveries exceeded moves message to advisory; ephemeral consumers auto-delete after inactivity
- Contract `propagate-edges` [event] edges -> clients (EDG-R01, EDG-R02, EDG-R03, EDG-R04, EDG-R05, EDG-R06, EDG-R07, EDG-R08, EDG-R09, EDG-R10)
  - idempotency: interest-only propagation; reconnect resynchronizes
  - on_failure: route/gateway/leaf reconnect restores interest graph
- Contract `enforce-accounts` [http] accounts -> clients (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R08, ACC-R09, ACC-R10, ACC-R11, ACC-R12)
  - idempotency: JWT/nkey validated per connection; permissions checked per pub/sub
  - on_failure: unauthorized publish/subscribe denied; revoked creds disconnect client

---
Gate status: OK
